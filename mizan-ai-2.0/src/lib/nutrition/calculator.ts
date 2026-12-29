import { getSportDefinition } from "./sports-engine";

export interface MacroTargets {
  dailyCalorieTarget: number;
  dailyProteinTarget: number;
  dailyCarbsTarget: number;
  dailyFatTarget: number;
  bmr: number;
  tdee: number;
}

const ACTIVITY_MULTIPLIERS: Record<string, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

/**
 * Deterministic Mifflin-St Jeor calculation with sport-specific, goal-aware,
 * and safety-bounded calorie and macronutrient targets (server-side source of truth).
 * Guarantees: Protein*4 + Carbs*4 + Fat*9 ≈ dailyCalorieTarget.
 */
export function calculateDailyTargets(params: {
  age: number;
  sex: string;
  heightCm: number;
  weightKg: number;
  activityLevel: string;
  goal: string;
  primarySport?: string | null;
  trainingIntensity?: string | null;
  exerciseFrequency?: number | null;
  customCalorieTarget?: number | null;
}): MacroTargets {
  const {
    age,
    sex,
    heightCm,
    weightKg,
    activityLevel,
    goal,
    primarySport,
    trainingIntensity,
    exerciseFrequency,
    customCalorieTarget,
  } = params;

  const sport = getSportDefinition(primarySport);
  const sexOffset = sex === "female" ? -161 : 5;
  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset);
  const multiplier = ACTIVITY_MULTIPLIERS[activityLevel] ?? 1.55;

  // Modest sport training-demand adjustment when frequency/intensity is elevated
  const freq = typeof exerciseFrequency === "number" && Number.isFinite(exerciseFrequency) ? exerciseFrequency : 3;
  const intensityBonus =
    trainingIntensity === "high" ? 120 : trainingIntensity === "low" ? -60 : 0;
  const freqBonus = freq >= 5 ? 100 : freq >= 4 ? 50 : 0;
  const tdee = Math.round(bmr * multiplier + intensityBonus + freqBonus);

  // Safe minimum floors (never extreme deficits)
  const safeMinCalories = sex === "female" ? 1200 : 1500;

  let targetCalories = tdee;
  if (goal === "weight_loss") {
    // Cap deficit safely at ~18% or 450 kcal max, never below safe floor
    const safeDeficit = Math.min(450, Math.round(tdee * 0.18));
    targetCalories = Math.max(safeMinCalories, tdee - safeDeficit);
  } else if (goal === "muscle_gain") {
    targetCalories = tdee + 300;
  } else if (goal === "performance") {
    targetCalories = tdee + sport.performanceCalorieBonus;
  }

  if (customCalorieTarget && Number.isFinite(customCalorieTarget)) {
    targetCalories = Math.max(safeMinCalories, Math.min(5500, Math.round(customCalorieTarget)));
  }

  // Sport- and goal-aware protein (g/kg)
  let proteinPerKg = sport.proteinPerKgBase;
  if (goal === "weight_loss") proteinPerKg = Math.max(proteinPerKg, 1.8);
  else if (goal === "muscle_gain") proteinPerKg = Math.max(proteinPerKg, 1.9);
  else if (goal === "performance") proteinPerKg = Math.max(proteinPerKg, 1.75);

  const dailyProteinTarget = Math.round(
    Math.min(240, Math.max(60, weightKg * proteinPerKg))
  );

  // Fat: 22%–28% of calories (minimum 0.65 g/kg for hormonal health)
  const minFatGrams = Math.round(weightKg * 0.65);
  const rawFatGrams = Math.round((targetCalories * sport.fatShare) / 9);
  const dailyFatTarget = Math.max(minFatGrams, Math.min(140, rawFatGrams));

  // Carbohydrates fill remaining energy so P*4 + C*4 + F*9 ≈ targetCalories
  const remainingCarbsKcal = Math.max(
    0,
    targetCalories - dailyProteinTarget * 4 - dailyFatTarget * 9
  );
  const dailyCarbsTarget = Math.round(remainingCarbsKcal / 4);

  // Harmonize final targetCalories to exact macro energy sum when needed
  const macroKcal = dailyProteinTarget * 4 + dailyCarbsTarget * 4 + dailyFatTarget * 9;

  return {
    dailyCalorieTarget: Math.abs(macroKcal - targetCalories) <= 15 ? targetCalories : macroKcal,
    dailyProteinTarget,
    dailyCarbsTarget,
    dailyFatTarget,
    bmr,
    tdee,
  };
}

export function scaleNutrients(
  per100g: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber?: number | null;
  },
  grams: number
) {
  const factor = Math.max(0, grams) / 100;
  const round1 = (v: number) => Math.round((v + 1e-9) * 10) / 10;
  return {
    calories: Math.round(per100g.calories * factor + 1e-9),
    protein: round1(per100g.protein * factor),
    carbs: round1(per100g.carbs * factor),
    fat: round1(per100g.fat * factor),
    fiber:
      per100g.fiber !== null && per100g.fiber !== undefined
        ? round1(per100g.fiber * factor)
        : null,
  };
}

const MET_VALUES: Record<string, Record<string, number>> = {
  walking: { low: 2.8, moderate: 3.5, high: 4.5 },
  running: { low: 7.0, moderate: 9.8, high: 11.5 },
  cycling: { low: 4.0, moderate: 6.8, high: 10.0 },
  swimming: { low: 5.8, moderate: 7.0, high: 9.8 },
  strength: { low: 3.5, moderate: 5.0, high: 6.0 },
  football: { low: 5.5, moderate: 7.0, high: 9.0 },
};

export interface ActivityEstimate {
  activity: string;
  intensity: string;
  durationMinutes: number;
  weightKg: number;
  source: "estimate";
  isEstimate: true;
  estimatedCaloriesLow: number;
  estimatedCaloriesHigh: number;
  estimatedCaloriesMid: number;
  heartRateGuidance?: {
    estimatedMaxHr: number;
    moderateZone: string;
    vigorousZone: string;
    isGeneralEstimateOnly: true;
  };
  safetyNoteAr: string;
  safetyNoteEn: string;
}

export function estimateActivityBurn(params: {
  activity: string;
  intensity?: "low" | "moderate" | "high";
  durationMinutes: number;
  weightKg?: number;
  age?: number;
  hasMedicalRisk?: boolean;
}): ActivityEstimate {
  const key = params.activity.toLowerCase();
  const intensity = params.intensity || "moderate";
  const metTable = MET_VALUES[key] || MET_VALUES.walking;
  const met = metTable[intensity] || 3.5;
  const weightKg = params.weightKg && params.weightKg > 25 ? params.weightKg : 75;
  const durationMinutes = Math.min(1440, Math.max(1, params.durationMinutes));
  const hours = durationMinutes / 60;

  const mid = Math.round(met * weightKg * hours);
  const low = Math.round(mid * 0.85);
  const high = Math.round(mid * 1.15);

  // Only provide general population HR reference for healthy adults (18-65) without medical risk flags.
  // Never emit vigorous HR targets for minors, older adults without medical context, or medical-risk queries.
  let heartRateGuidance: ActivityEstimate["heartRateGuidance"];
  if (!params.hasMedicalRisk && params.age && params.age >= 18 && params.age <= 65) {
    const maxHr = 220 - params.age;
    heartRateGuidance = {
      estimatedMaxHr: maxHr,
      moderateZone: `${Math.round(maxHr * 0.5)}–${Math.round(maxHr * 0.7)} bpm`,
      vigorousZone: `${Math.round(maxHr * 0.7)}–${Math.round(maxHr * 0.85)} bpm`,
      isGeneralEstimateOnly: true,
    };
  }

  return {
    activity: params.activity,
    intensity,
    durationMinutes,
    weightKg,
    source: "estimate",
    isEstimate: true,
    estimatedCaloriesLow: low,
    estimatedCaloriesHigh: high,
    estimatedCaloriesMid: mid,
    heartRateGuidance,
    safetyNoteAr:
      "هذه الأرقام تقديرية (±15%) وليست وصفة طبية شخصية، وتختلف حسب لياقتك وسرعتك وحالتك الصحية. توقف فوراً واستشر طبيباً عند الشعور بألم في الصدر أو دوخة أو ضيق نفس غير معتاد.",
    safetyNoteEn:
      "These values are general MET estimates (±15%), not a medically personalized prescription, and vary with pace, fitness, and health history. Stop and consult a doctor if you feel chest pain, dizziness, or unusual shortness of breath.",
  };
}

export interface MovementPlan {
  dailyStepsTarget: string;
  weeklyCardioMinutes: number;
  weeklyStrengthSessions: number;
  activityLevelLabelAr: string;
  activityLevelLabelEn: string;
  headlineAr: string;
  headlineEn: string;
  detailAr: string;
  detailEn: string;
}

export interface GoalComparisonResult {
  baseline: MacroTargets;
  adjusted: MacroTargets;
  goal: string;
  goalLabelAr: string;
  goalLabelEn: string;
  calorieDelta: number;
  proteinDelta: number;
  carbsDelta: number;
  fatDelta: number;
  explanationAr: string;
  explanationEn: string;
  movementPlan: MovementPlan;
}

const GOAL_LABELS: Record<string, { ar: string; en: string }> = {
  weight_loss: { ar: "خسارة الدهون والوزن", en: "Fat & Weight Loss" },
  muscle_gain: { ar: "بناء العضل", en: "Muscle Gain" },
  maintain: { ar: "ثبات الوزن", en: "Weight Maintenance" },
  performance: { ar: "الأداء الرياضي", en: "Athletic Performance" },
  healthy_eating: { ar: "تغذية صحية متوازنة", en: "Balanced Healthy Eating" },
};

const ACTIVITY_LABELS: Record<string, { ar: string; en: string }> = {
  sedentary: { ar: "خامل (قليل الحركة)", en: "Sedentary" },
  light: { ar: "نشاط خفيف", en: "Lightly Active" },
  moderate: { ar: "نشاط متوسط", en: "Moderately Active" },
  active: { ar: "نشيط", en: "Active" },
  very_active: { ar: "نشيط جداً / رياضي", en: "Very Active" },
};

/**
 * Computes the user's natural maintenance baseline (no goal modifier) alongside
 * their goal-adjusted nutrition targets AND a realistic daily movement plan
 * tailored to both their goal and current activity level.
 */
export function calculateGoalComparison(params: {
  age: number;
  sex: string;
  heightCm: number;
  weightKg: number;
  activityLevel: string;
  goal: string;
  primarySport?: string | null;
  trainingIntensity?: string | null;
  exerciseFrequency?: number | null;
}): GoalComparisonResult {
  const baseline = calculateDailyTargets({
    ...params,
    goal: "maintain",
    customCalorieTarget: null,
  });
  const adjusted = calculateDailyTargets({
    ...params,
    customCalorieTarget: null,
  });

  const calorieDelta = adjusted.dailyCalorieTarget - baseline.dailyCalorieTarget;
  const proteinDelta = adjusted.dailyProteinTarget - baseline.dailyProteinTarget;
  const carbsDelta = adjusted.dailyCarbsTarget - baseline.dailyCarbsTarget;
  const fatDelta = adjusted.dailyFatTarget - baseline.dailyFatTarget;

  const goalMeta = GOAL_LABELS[params.goal] || GOAL_LABELS.maintain;
  const actMeta = ACTIVITY_LABELS[params.activityLevel] || ACTIVITY_LABELS.moderate;

  // Tailored movement plan by BOTH goal & activity level
  const isSedentary = params.activityLevel === "sedentary";
  const isLight = params.activityLevel === "light";
  const isHighAct = params.activityLevel === "active" || params.activityLevel === "very_active";

  let movementPlan: MovementPlan;
  if (params.goal === "weight_loss") {
    const dailyStepsTarget = isSedentary
      ? "6,500–8,000"
      : isLight
      ? "8,000–10,000"
      : isHighAct
      ? "10,000–12,500"
      : "9,000–11,000";
    const weeklyCardioMinutes = isSedentary ? 120 : isLight ? 150 : 180;
    const weeklyStrengthSessions = isSedentary ? 2 : 3;
    movementPlan = {
      dailyStepsTarget,
      weeklyCardioMinutes,
      weeklyStrengthSessions,
      activityLevelLabelAr: actMeta.ar,
      activityLevelLabelEn: actMeta.en,
      headlineAr: "حركة منتظمة لحرق الدهون وحماية العضل",
      headlineEn: "Steady daily movement to burn fat & protect muscle",
      detailAr: `بهدف خسارة الوزن ومع مستوى حركتك (${actMeta.ar}): استهدف ${dailyStepsTarget} خطوة يومياً + ${weeklyCardioMinutes} دقيقة مشي سريع/كارديو أسبوعياً + ${weeklyStrengthSessions} جلسات مقاومة للحفاظ على الكتلة العضلية.`,
      detailEn: `For fat loss at your activity level (${actMeta.en}): aim for ${dailyStepsTarget} steps/day + ${weeklyCardioMinutes} min/week brisk walking or cardio + ${weeklyStrengthSessions} strength sessions to preserve lean muscle.`,
    };
  } else if (params.goal === "muscle_gain") {
    const dailyStepsTarget = isSedentary ? "6,000–7,500" : "7,500–9,000";
    const weeklyCardioMinutes = isHighAct ? 120 : 90;
    const weeklyStrengthSessions = isSedentary ? 3 : 4;
    movementPlan = {
      dailyStepsTarget,
      weeklyCardioMinutes,
      weeklyStrengthSessions,
      activityLevelLabelAr: actMeta.ar,
      activityLevelLabelEn: actMeta.en,
      headlineAr: "أولوية لتمارين المقاومة مع حركة خفيفة صحية",
      headlineEn: "Prioritize resistance training with light daily steps",
      detailAr: `بهدف بناء العضل ومع مستوى حركتك (${actMeta.ar}): ركّز على ${weeklyStrengthSessions} جلسات مقاومة أسبوعياً مع ${dailyStepsTarget} خطوة يومياً وكارديو خفيف (${weeklyCardioMinutes} دقيقة/أسبوع) لدعم صحة القلب بدون استنزاف الفائض الحراري.`,
      detailEn: `For muscle gain (${actMeta.en}): prioritize ${weeklyStrengthSessions} resistance sessions/week, ${dailyStepsTarget} daily steps, and light cardio (${weeklyCardioMinutes} min/week) to support recovery without burning away your surplus.`,
    };
  } else if (params.goal === "performance") {
    const dailyStepsTarget = isHighAct ? "9,000–12,000" : "8,000–10,000";
    const weeklyCardioMinutes = isHighAct ? 210 : 160;
    const weeklyStrengthSessions = 3;
    movementPlan = {
      dailyStepsTarget,
      weeklyCardioMinutes,
      weeklyStrengthSessions,
      activityLevelLabelAr: actMeta.ar,
      activityLevelLabelEn: actMeta.en,
      headlineAr: "توازن بين تمارين رياضتك والاستشفاء الذكي",
      headlineEn: "Balance sport conditioning with structured recovery",
      detailAr: `لرفع الأداء الرياضي (${actMeta.ar}): اجمع بين ${weeklyCardioMinutes} دقيقة لياقة/رياضة أسبوعياً + ${weeklyStrengthSessions} جلسات قوة وثبات + ${dailyStepsTarget} خطوة يومياً مع يوم استشفاء نشط.`,
      detailEn: `For athletic performance (${actMeta.en}): pair ${weeklyCardioMinutes} min/week sport conditioning + ${weeklyStrengthSessions} strength sessions + ${dailyStepsTarget} daily steps, plus dedicated active recovery.`,
    };
  } else {
    const dailyStepsTarget = isSedentary ? "6,000–7,500" : isHighAct ? "9,000–11,000" : "7,500–9,500";
    const weeklyCardioMinutes = isSedentary ? 120 : 150;
    const weeklyStrengthSessions = 2;
    movementPlan = {
      dailyStepsTarget,
      weeklyCardioMinutes,
      weeklyStrengthSessions,
      activityLevelLabelAr: actMeta.ar,
      activityLevelLabelEn: actMeta.en,
      headlineAr: "حركة يومية متوازنة لصحة وثبات مستدام",
      headlineEn: "Balanced daily activity for sustainable health",
      detailAr: `للحفاظ على وزنك وصحتك (${actMeta.ar}): استهدف ${dailyStepsTarget} خطوة يومياً مع ${weeklyCardioMinutes} دقيقة حركة هوائية أسبوعياً وجلستي مقاومة خفيفة.`,
      detailEn: `To maintain weight and vitality (${actMeta.en}): aim for ${dailyStepsTarget} daily steps, ${weeklyCardioMinutes} min/week moderate cardio, and ${weeklyStrengthSessions} strength sessions.`,
    };
  }

  let explanationAr: string;
  let explanationEn: string;
  if (params.goal === "weight_loss") {
    explanationAr = `لو بدون هدف (ثبات الوزن)، احتياجك الطبيعي هو ${baseline.dailyCalorieTarget} سعرة (${baseline.dailyProteinTarget}g بروتين · ${baseline.dailyCarbsTarget}g كارب · ${baseline.dailyFatTarget}g دهون). ولأن هدفك خسارة الوزن، خفّضنا السعرات بـ ${Math.abs(calorieDelta)} سعرة لتصبح ${adjusted.dailyCalorieTarget} سعرة مع رفع البروتين لحماية عضلاتك.`;
    explanationEn = `Without a goal (maintenance), your body naturally needs ${baseline.dailyCalorieTarget} kcal (${baseline.dailyProteinTarget}g P · ${baseline.dailyCarbsTarget}g C · ${baseline.dailyFatTarget}g F). Because your goal is fat loss, we set a safe ${Math.abs(calorieDelta)} kcal deficit to ${adjusted.dailyCalorieTarget} kcal while keeping protein high to protect lean muscle.`;
  } else if (params.goal === "muscle_gain") {
    explanationAr = `احتياجك الطبيعي للثبات هو ${baseline.dailyCalorieTarget} سعرة. ولأن هدفك بناء العضل، أضفنا فائضاً نظيفاً (+${calorieDelta} سعرة) ليصبح ${adjusted.dailyCalorieTarget} سعرة مع بروتين أعلى (${adjusted.dailyProteinTarget}g) وكارب داعم للطاقة (${adjusted.dailyCarbsTarget}g).`;
    explanationEn = `Your maintenance baseline is ${baseline.dailyCalorieTarget} kcal. Because your goal is muscle gain, we added a clean +${calorieDelta} kcal surplus to ${adjusted.dailyCalorieTarget} kcal with elevated protein (${adjusted.dailyProteinTarget}g) and training carbs (${adjusted.dailyCarbsTarget}g).`;
  } else if (params.goal === "performance") {
    explanationAr = `احتياجك الطبيعي للثبات هو ${baseline.dailyCalorieTarget} سعرة. ولأن هدفك الأداء الرياضي، رفعنا طاقتك اليومية إلى ${adjusted.dailyCalorieTarget} سعرة لتغذية التمارين والاستشفاء.`;
    explanationEn = `Your maintenance baseline is ${baseline.dailyCalorieTarget} kcal. For athletic performance, we adjusted your daily fuel to ${adjusted.dailyCalorieTarget} kcal to power training and recovery.`;
  } else {
    explanationAr = `احتياجك الطبيعي للثبات والتوازن هو ${baseline.dailyCalorieTarget} سعرة (${baseline.dailyProteinTarget}g بروتين · ${baseline.dailyCarbsTarget}g كارب · ${baseline.dailyFatTarget}g دهون) متوافق تماماً مع مستوى حركتك الحالي.`;
    explanationEn = `Your maintenance target matches your natural baseline of ${baseline.dailyCalorieTarget} kcal (${baseline.dailyProteinTarget}g P · ${baseline.dailyCarbsTarget}g C · ${baseline.dailyFatTarget}g F) for steady weight and energy.`;
  }

  return {
    baseline,
    adjusted,
    goal: params.goal,
    goalLabelAr: goalMeta.ar,
    goalLabelEn: goalMeta.en,
    calorieDelta,
    proteinDelta,
    carbsDelta,
    fatDelta,
    explanationAr,
    explanationEn,
    movementPlan,
  };
}

export type MacroKey = "protein" | "carbs" | "fat";

export interface BurnOption {
  type: "brisk_walk" | "running" | "intense_workout";
  labelAr: string;
  labelEn: string;
  minutes: number;
  estimatedKcal: number;
}

export interface DailyBalanceAdvice {
  status:
    | "in_progress"
    | "fill_missing_within_calories"
    | "calories_closed_need_burn"
    | "balanced_all_done";
  caloriesClosed: boolean;
  remainingCalories: number;
  overCalories: number;
  closedMacros: MacroKey[];
  missingMacros: Array<{
    key: MacroKey;
    labelAr: string;
    labelEn: string;
    remainingGrams: number;
    kcalNeeded: number;
    examplesAr: string;
    examplesEn: string;
  }>;
  burnTargetKcal: number;
  burnOptions: BurnOption[];
  headlineAr: string;
  headlineEn: string;
  messageAr: string;
  messageEn: string;
}

const MACRO_META: Record<
  MacroKey,
  {
    labelAr: string;
    labelEn: string;
    kcalPerGram: number;
    examplesAr: string;
    examplesEn: string;
  }
> = {
  protein: {
    labelAr: "البروتين",
    labelEn: "Protein",
    kcalPerGram: 4,
    examplesAr: "صدر دجاج مشوي، تونة بالماء، بياض بيض، أو لبن يوناني قليل الدسم",
    examplesEn: "grilled chicken breast, water-packed tuna, egg whites, or low-fat Greek yogurt",
  },
  carbs: {
    labelAr: "الكارب",
    labelEn: "Carbs",
    kcalPerGram: 4,
    examplesAr: "رز، شوفان، بطاطا مشوية، تمر، أو فاكهة طازجة",
    examplesEn: "rice, oats, baked potato, dates, or fresh fruit",
  },
  fat: {
    labelAr: "الدهون الصحية",
    labelEn: "Healthy Fats",
    kcalPerGram: 9,
    examplesAr: "زيت زيتون، حفنة مكسرات نيئة، أفوكادو، أو ملعقة طحينة",
    examplesEn: "olive oil, a small handful of raw nuts, avocado, or a spoon of tahini",
  },
};

/**
 * Smart Daily Macro-vs-Calorie Balance Advisor:
 * - If calories remain AND 1-2 macros are closed while another is still missing:
 *   guides the user to fill the missing macro(s) within their remaining calories.
 * - If calories are ALREADY closed/exceeded BUT 1+ macro is still missing:
 *   calculates exact calories to earn back via brisk walking, running, or intense
 *   training so the user can finish their missing macro(s) without blowing their goal.
 */
export function evaluateDailyMacroCalorieBalance(params: {
  targets: { calories: number; protein: number; carbs: number; fat: number };
  consumed: { calories: number; protein: number; carbs: number; fat: number };
  weightKg?: number | null;
}): DailyBalanceAdvice {
  const { targets, consumed } = params;
  const weightKg =
    params.weightKg && Number.isFinite(params.weightKg) && params.weightKg >= 30 && params.weightKg <= 250
      ? params.weightKg
      : 75;

  const remainingCalories = Math.max(0, Math.round(targets.calories - consumed.calories));
  const overCalories = Math.max(0, Math.round(consumed.calories - targets.calories));
  const caloriesClosed = remainingCalories <= 50 || overCalories > 0;

  const closedMacros: MacroKey[] = [];
  const missingMacros: DailyBalanceAdvice["missingMacros"] = [];

  for (const key of ["protein", "carbs", "fat"] as const) {
    const target = Math.max(1, targets[key]);
    const val = Math.max(0, consumed[key]);
    const rem = Math.max(0, Math.round((target - val) * 10) / 10);
    // Treat >= 95% (or within 3g) as closed
    if (val >= target * 0.95 || rem <= 3) {
      closedMacros.push(key);
    } else {
      const meta = MACRO_META[key];
      missingMacros.push({
        key,
        labelAr: meta.labelAr,
        labelEn: meta.labelEn,
        remainingGrams: Math.round(rem),
        kcalNeeded: Math.round(rem * meta.kcalPerGram),
        examplesAr: meta.examplesAr,
        examplesEn: meta.examplesEn,
      });
    }
  }

  // Case 1: All 3 macros closed
  if (missingMacros.length === 0) {
    return {
      status: "balanced_all_done",
      caloriesClosed,
      remainingCalories,
      overCalories,
      closedMacros,
      missingMacros: [],
      burnTargetKcal: 0,
      burnOptions: [],
      headlineAr: "توازن غذائي مثالي اليوم!",
      headlineEn: "Perfect macro balance today!",
      messageAr:
        overCalories > 150
          ? `أقفلت البروتين والكارب والدهون! وبما أن السعرات زادت بـ ${overCalories} سعرة، مشي خفيف 20–30 دقيقة يساعد على التوازن.`
          : "ممتاز! أقفلت احتياجك اليومي من البروتين والكارب والدهون بنجاح.",
      messageEn:
        overCalories > 150
          ? `All 3 macros are locked in! Since calories are +${overCalories} kcal over, a light 20–30 min walk keeps your balance on track.`
          : "Awesome! You hit your daily Protein, Carbs, and Fat targets cleanly.",
    };
  }

  // Case 2: Calories CLOSED (or exceeded), yet 1+ macro is STILL missing -> Need Movement/Burn!
  if (caloriesClosed && consumed.calories > 0) {
    const missingKcal = missingMacros.reduce((sum, m) => sum + m.kcalNeeded, 0);
    const burnTargetKcal = Math.min(850, Math.max(80, missingKcal + Math.min(300, overCalories)));

    const walkMin = Math.min(120, Math.max(12, Math.round((burnTargetKcal / (4.3 * weightKg)) * 60)));
    const runMin = Math.min(75, Math.max(8, Math.round((burnTargetKcal / (8.5 * weightKg)) * 60)));
    const workoutMin = Math.min(90, Math.max(10, Math.round((burnTargetKcal / (7.0 * weightKg)) * 60)));

    const burnOptions: BurnOption[] = [
      {
        type: "brisk_walk",
        labelAr: "مشي سريع",
        labelEn: "Brisk Walk",
        minutes: walkMin,
        estimatedKcal: Math.round((4.3 * weightKg * walkMin) / 60),
      },
      {
        type: "running",
        labelAr: "جري / هرولة",
        labelEn: "Running",
        minutes: runMin,
        estimatedKcal: Math.round((8.5 * weightKg * runMin) / 60),
      },
      {
        type: "intense_workout",
        labelAr: "تمرين مكثّف",
        labelEn: "Intense Workout",
        minutes: workoutMin,
        estimatedKcal: Math.round((7.0 * weightKg * workoutMin) / 60),
      },
    ];

    const missingListAr = missingMacros.map((m) => `${m.labelAr} (${m.remainingGrams}g)`).join(" و");
    const missingListEn = missingMacros.map((m) => `${m.labelEn} (${m.remainingGrams}g)`).join(" & ");

    return {
      status: "calories_closed_need_burn",
      caloriesClosed: true,
      remainingCalories,
      overCalories,
      closedMacros,
      missingMacros,
      burnTargetKcal,
      burnOptions,
      headlineAr: "أقفلت السعرات وما زال ينقصك ماكرو — تحرّك لتحرق وتكمّل!",
      headlineEn: "Calories reached, macro still open — burn to complete!",
      messageAr: `أقفلت سعراتك اليومية لكن ما زال ينقصك ${missingListAr}. احرق تقريباً ${burnTargetKcal} سعرة بالحركة ثم أكمِل احتياجك بـ ${missingMacros[0].examplesAr} بدون كسر هدفك.`,
      messageEn: `You reached your daily calories, but you still need ${missingListEn}. Burn ~${burnTargetKcal} kcal with movement so you can finish with ${missingMacros[0].examplesEn} without exceeding your goal.`,
    };
  }

  // Case 3: Calories STILL remaining (>50 kcal) AND at least 1 macro is already closed -> Smart Fill!
  if (closedMacros.length > 0 && consumed.calories > 0) {
    const closedAr = closedMacros.map((k) => MACRO_META[k].labelAr).join(" و");
    const closedEn = closedMacros.map((k) => MACRO_META[k].labelEn).join(" & ");
    const missingListAr = missingMacros.map((m) => `${m.labelAr} (${m.remainingGrams}g)`).join(" و");
    const missingListEn = missingMacros.map((m) => `${m.labelEn} (${m.remainingGrams}g)`).join(" & ");
    const primaryMissing = missingMacros[0];

    return {
      status: "fill_missing_within_calories",
      caloriesClosed: false,
      remainingCalories,
      overCalories: 0,
      closedMacros,
      missingMacros,
      burnTargetKcal: 0,
      burnOptions: [],
      headlineAr: `كمّل ${primaryMissing.labelAr} ضمن السعرات المتبقية`,
      headlineEn: `Finish ${primaryMissing.labelEn} within remaining kcal`,
      messageAr: `أقفلت ${closedAr} وتبقّى لك ${remainingCalories} سعرة — ركّز الآن على إكمال ${missingListAr} (مثلاً: ${primaryMissing.examplesAr}).`,
      messageEn: `You closed ${closedEn} with ${remainingCalories} kcal left — focus now on completing ${missingListEn} (e.g. ${primaryMissing.examplesEn}).`,
    };
  }

  // Case 4: Normal progress
  return {
    status: "in_progress",
    caloriesClosed: false,
    remainingCalories,
    overCalories: 0,
    closedMacros,
    missingMacros,
    burnTargetKcal: 0,
    burnOptions: [],
    headlineAr: "",
    headlineEn: "",
    messageAr: "",
    messageEn: "",
  };
}
