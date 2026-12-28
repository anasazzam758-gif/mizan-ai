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
