import { getSportDefinition } from "@/lib/nutrition/sports-engine";

export const ACTIVITY_CATEGORIES = [
  "sport_training",
  "strength",
  "cardio",
  "daily_movement",
] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const FLAME_RING_IDS = ["calories", "protein", "carbs", "fat", "workout"] as const;
export type FlameRingId = (typeof FLAME_RING_IDS)[number];

export interface FlameRingItem {
  id: FlameRingId;
  labelEn: string;
  labelAr: string;
  completed: boolean;
  progressTextEn: string;
  progressTextAr: string;
  pct: number;
}

export interface DailyFlameProgress {
  rings: FlameRingItem[];
  completedRingIds: FlameRingId[];
  completedCount: number;
  totalGoals: 4 | 5;
  completionPct: number;
  allGoalsCompleted: boolean;
  hasAnyWorkout: boolean;
  completedWorkoutCategories: string[];
  motivationEn: string;
  motivationAr: string;
}

export function getFlameMotivation(stage: number, totalGoals: 4 | 5 = 5): { en: string; ar: string } {
  const s = Math.min(totalGoals, Math.max(0, stage));
  if (totalGoals === 5) {
    const messages5: Record<number, { en: string; ar: string }> = {
      0: {
        en: "Spark the flame! Each goal adds 20% toward a blazing 100% day.",
        ar: "أشعل الشعلة! كل هدف يضيف 20% نحو يوم خارق 100%.",
      },
      1: {
        en: "Nice spark, champ! 20% locked in (1/5) — keep going!",
        ar: "بداية قوية يا بطل! 20% (1/5) — الشعلة بدأت تضوي، يلا كفّي!",
      },
      2: {
        en: "Heating up! 40% complete (2/5) — strong momentum!",
        ar: "شغل مرتب يا بطل! 40% (2/5) — الشعلة عم تقوى!",
      },
      3: {
        en: "Past halfway! 60% complete (3/5) — keep pushing!",
        ar: "تجاوزت النص يا وحش! 60% (3/5) — كمّل ولا توقف!",
      },
      4: {
        en: "Almost blazing! 80% complete (4/5) — just 1 goal left!",
        ar: "باقي هدف واحد بس! 80% (4/5) — الشعلة على وشك التوهج الكامل!",
      },
      5: {
        en: "LEGENDARY DAY! 100% (5/5) — Calories, Macros & Activity all locked in!",
        ar: "يوم خارق 100%! (5/5) أقفلت السعرات والبروتين والكارب والدهون والنشاط — عشت يا بطل!",
      },
    };
    return messages5[s];
  }

  const messages4: Record<number, { en: string; ar: string }> = {
    0: {
      en: "Complete 1 activity or log your meals to spark the flame!",
      ar: "أنجز نشاطاً واحداً أو سجّل وجباتك لإشعال اللهب اليوم!",
    },
    1: {
      en: "Way to go, champ! 1/4 locked in — keep pushing!",
      ar: "عشت يا بطل! أول هدف تم (1/4) — يلا كفّي الباقي!",
    },
    2: {
      en: "You're crushing it, champ! Halfway there (2/4) — keep going!",
      ar: "يا بطل! نص الطريق خلص (2/4) — عشت، يلا كفّي ولا توقف!",
    },
    3: {
      en: "Beast mode, champ! 3/4 done — just one more to light the full flame!",
      ar: "وحش يا بطل! (3/4) — ضايل هدف واحد ويكتمل يومك بالكامل!",
    },
    4: {
      en: "Unstoppable champ! 4/4 complete today — your daily streak is locked in!",
      ar: "عشت يا بطل! أتممت 4/4 اليوم (نشاط + بروتين + كارب + دهون) — سلسلتك شغالة!",
    },
  };
  return messages4[s];
}

/**
 * Evaluates daily flame goals:
 * - When `calories` is provided (standard live mode): 5 pillars × 20% each = 100% blazing day!
 *   (1) Calories (2) Protein (3) Carbs (4) Fat (5) Any 1 of 4 Physical Activities.
 * - When `calories` is omitted (legacy 4-ring caller compatibility): 4 pillars × 25% each.
 */
export function evaluateDailyFlameRings(params: {
  completedWorkoutCategories: string[];
  consumed: { calories?: number; protein: number; carbs: number; fat: number };
  targets: { calories?: number; protein: number; carbs: number; fat: number };
}): DailyFlameProgress {
  const uniqueWorkouts = Array.from(new Set(params.completedWorkoutCategories));
  const hasAnyWorkout = uniqueWorkouts.length >= 1;
  const includeCalories =
    typeof params.consumed.calories === "number" &&
    typeof params.targets.calories === "number" &&
    params.targets.calories > 0;

  const calCons = Math.round(params.consumed.calories ?? 0);
  const calTgt = Math.max(1, Math.round(params.targets.calories ?? 2000));
  const pCons = Math.round(params.consumed.protein * 10) / 10;
  const cCons = Math.round(params.consumed.carbs * 10) / 10;
  const fCons = Math.round(params.consumed.fat * 10) / 10;

  const pTgt = Math.max(1, Math.round(params.targets.protein));
  const cTgt = Math.max(1, Math.round(params.targets.carbs));
  const fTgt = Math.max(1, Math.round(params.targets.fat));

  // Calories goal completes at >= 90% of target (reasonable real-world fulfillment)
  const caloriesDone = includeCalories && calCons >= Math.round(calTgt * 0.9);
  const proteinDone = Math.round(pCons) >= pTgt;
  const carbsDone = Math.round(cCons) >= cTgt;
  const fatDone = Math.round(fCons) >= fTgt;

  const clampPct = (val: number, max: number) =>
    Math.min(100, Math.round((Math.max(0, val) / Math.max(1, max)) * 100));

  const rings: FlameRingItem[] = [];
  if (includeCalories) {
    rings.push({
      id: "calories",
      labelEn: "Calories",
      labelAr: "السعرات",
      completed: caloriesDone,
      progressTextEn: `${calCons} / ${calTgt} kcal`,
      progressTextAr: `${calCons} / ${calTgt} سعرة`,
      pct: clampPct(calCons, calTgt),
    });
  }

  rings.push(
    {
      id: "workout",
      labelEn: "Daily Activity",
      labelAr: "النشاط البدني",
      completed: hasAnyWorkout,
      progressTextEn: hasAnyWorkout
        ? `${uniqueWorkouts.length} done ✓`
        : "Pick 1 of 4",
      progressTextAr: hasAnyWorkout
        ? `تم ${uniqueWorkouts.length} ✓`
        : "اختر 1 من 4",
      pct: hasAnyWorkout ? 100 : 0,
    },
    {
      id: "protein",
      labelEn: "Protein Goal",
      labelAr: "هدف البروتين",
      completed: proteinDone,
      progressTextEn: `${Math.round(pCons)}g / ${pTgt}g`,
      progressTextAr: `${Math.round(pCons)} / ${pTgt} غ`,
      pct: clampPct(pCons, pTgt),
    },
    {
      id: "carbs",
      labelEn: "Carbs Goal",
      labelAr: "هدف الكارب",
      completed: carbsDone,
      progressTextEn: `${Math.round(cCons)}g / ${cTgt}g`,
      progressTextAr: `${Math.round(cCons)} / ${cTgt} غ`,
      pct: clampPct(cCons, cTgt),
    },
    {
      id: "fat",
      labelEn: "Fat Goal",
      labelAr: "هدف الدهون",
      completed: fatDone,
      progressTextEn: `${Math.round(fCons)}g / ${fTgt}g`,
      progressTextAr: `${Math.round(fCons)} / ${fTgt} غ`,
      pct: clampPct(fCons, fTgt),
    }
  );

  const totalGoals: 4 | 5 = includeCalories ? 5 : 4;
  const completedRingIds = rings.filter((r) => r.completed).map((r) => r.id);
  const completedCount = completedRingIds.length;
  const completionPct = Math.round((completedCount / totalGoals) * 100);
  const motivation = getFlameMotivation(completedCount, totalGoals);

  return {
    rings,
    completedRingIds,
    completedCount,
    totalGoals,
    completionPct,
    allGoalsCompleted: completedCount >= totalGoals,
    hasAnyWorkout,
    completedWorkoutCategories: uniqueWorkouts,
    motivationEn: motivation.en,
    motivationAr: motivation.ar,
  };
}

export interface DailySummaryRecord {
  activityDate: string; // YYYY-MM-DD
  completedCategories: string[];
  completedCount: number;
  totalGoals: number;
  completionPct: number;
  allGoalsCompleted: boolean;
  qualifiesForStreak: boolean;
  isRecoveryDay: boolean;
}

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalCompletedDays: number;
  weeklyCompletedDays: number;
  weeklyAvgCompletionPct: number;
  calendarDays: {
    date: string;
    completedCount: number;
    totalGoals: number;
    completionPct: number;
    allGoalsCompleted: boolean;
    isRecoveryDay: boolean;
  }[];
}

export interface ChallengeItem {
  id: string;
  scope: "daily" | "weekly";
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  current: number;
  target: number;
  completed: boolean;
  pct: number;
}

export interface MonthlyCommitmentTier {
  minPct: number;
  maxPct: number;
  tierIndex: number; // 0..9
  badge: string;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  accentClass: string;
}

export interface MonthlyCommitmentReport {
  monthKey: string; // YYYY-MM
  elapsedDays: number;
  activeDays: number; // days with >= 25%
  fullDays: number; // days with 100%
  commitmentPct: number; // 0..100 average across elapsed days of this month
  tier: MonthlyCommitmentTier;
  dailyBreakdown: {
    date: string;
    dayNumber: number;
    completedCount: number;
    totalGoals: number;
    pct: number;
    stage: 0 | 1 | 2 | 3 | 4;
  }[];
}

export const MONTHLY_COMMITMENT_TIERS: MonthlyCommitmentTier[] = [
  {
    minPct: 0,
    maxPct: 9,
    tierIndex: 0,
    badge: "🌱",
    titleAr: "بداية الرحلة",
    titleEn: "Fresh Start",
    messageAr: "كل إنجاز كبير يبدأ بخطوة واحدة — أشعل أول 25% اليوم!",
    messageEn: "Every great journey starts with one spark — ignite your first 25% today!",
    accentClass: "text-zinc-700 bg-zinc-100 border-zinc-300",
  },
  {
    minPct: 10,
    maxPct: 19,
    tierIndex: 1,
    badge: "✨",
    titleAr: "شرارة أولى",
    titleEn: "First Spark",
    messageAr: "بدأت تتحرك فعلياً! استمر وهدفك القادم تجاوز 20% هذا الشهر.",
    messageEn: "You've sparked momentum! Keep showing up and push past 20% this month.",
    accentClass: "text-yellow-800 bg-yellow-50 border-yellow-300",
  },
  {
    minPct: 20,
    maxPct: 29,
    tierIndex: 2,
    badge: "⚡",
    titleAr: "خطوة ثابتة",
    titleEn: "Rising Momentum",
    messageAr: "تقدّم واضح وخطوات ثابتة — كل يوم تضيف فيه إنجازاً يرفع رصيدك!",
    messageEn: "Clear forward motion — every daily goal logged lifts your monthly score!",
    accentClass: "text-amber-800 bg-amber-50 border-amber-300",
  },
  {
    minPct: 30,
    maxPct: 39,
    tierIndex: 3,
    badge: "🔥",
    titleAr: "إيقاع متصاعد",
    titleEn: "Building Rhythm",
    messageAr: "عاداتك الصحية بدأت تترسّخ — أنت تقترب بقوة من منتصف الطريق!",
    messageEn: "Your healthy habits are locking in — you're closing in on the halfway mark!",
    accentClass: "text-orange-800 bg-orange-50 border-orange-300",
  },
  {
    minPct: 40,
    maxPct: 49,
    tierIndex: 4,
    badge: "🎯",
    titleAr: "على أعتاب التوازن",
    titleEn: "Approaching Balance",
    messageAr: "قريب جداً من حاجز الـ 50%! دفعة بسيطة وتدخل منطقة الالتزام القوي.",
    messageEn: "So close to 50%! One strong push moves you into solid consistency.",
    accentClass: "text-orange-900 bg-orange-100 border-orange-300",
  },
  {
    minPct: 50,
    maxPct: 59,
    tierIndex: 5,
    badge: "💪",
    titleAr: "التزام متوازن",
    titleEn: "Solid Consistency",
    messageAr: "تخطّيت النصف بنجاح! التزامك الشهري ممتاز ويصنع فرقاً حقيقياً.",
    messageEn: "Past the halfway milestone! Your monthly consistency is building real results.",
    accentClass: "text-emerald-800 bg-emerald-50 border-emerald-300",
  },
  {
    minPct: 60,
    maxPct: 69,
    tierIndex: 6,
    badge: "🚀",
    titleAr: "انضباط قوي",
    titleEn: "Strong Discipline",
    messageAr: "أداء منتظم ومبهر طوال الشهر — انضباطك يميزك بوضوح!",
    messageEn: "Impressive, steady discipline across the month — your consistency stands out!",
    accentClass: "text-emerald-900 bg-emerald-100 border-emerald-400",
  },
  {
    minPct: 70,
    maxPct: 79,
    tierIndex: 7,
    badge: "🏅",
    titleAr: "مستوى رياضي متقدّم",
    titleEn: "High Performer",
    messageAr: "التزام عالٍ جداً ينعكس مباشرة على طاقتك وصحتك — مستوى بطولي!",
    messageEn: "High-level commitment that directly fuels your energy and physique!",
    accentClass: "text-red-800 bg-red-50 border-red-300",
  },
  {
    minPct: 80,
    maxPct: 89,
    tierIndex: 8,
    badge: "👑",
    titleAr: "نخبة ميزانك",
    titleEn: "Mizanak Elite",
    messageAr: "انضباط استثنائي يُحتذى به — أنت من نخبة الملتزمين هذا الشهر!",
    messageEn: "Exceptional discipline — you're in the Mizanak Elite tier this month!",
    accentClass: "text-red-900 bg-red-100 border-red-400",
  },
  {
    minPct: 90,
    maxPct: 100,
    tierIndex: 9,
    badge: "🏆",
    titleAr: "بطل الشهر الأسطوري",
    titleEn: "Legendary Champion",
    messageAr: "التزام أسطوري شبه كامل! إنجاز استثنائي وتوهّج كامل طوال الشهر 🏆🔥",
    messageEn: "Near-perfect legendary dedication! An extraordinary blazing month 🏆🔥",
    accentClass: "text-red-950 bg-gradient-to-r from-amber-100 via-orange-100 to-red-100 border-red-400",
  },
];

export function getMonthlyCommitmentTier(pct: number): MonthlyCommitmentTier {
  const clamped = Math.min(100, Math.max(0, Math.round(pct)));
  return (
    MONTHLY_COMMITMENT_TIERS.find((t) => clamped >= t.minPct && clamped <= t.maxPct) ??
    MONTHLY_COMMITMENT_TIERS[0]
  );
}

/**
 * Aggregates daily achievement scores (0%, 25%, 50%, 75%, 100%) across all elapsed days
 * of the current calendar month (day 1 .. todayDate) to produce an honest monthly commitment %.
 */
export function computeMonthlyCommitment(
  summaries: DailySummaryRecord[],
  todayDate: string
): MonthlyCommitmentReport {
  const [yStr, mStr, dStr] = todayDate.split("-");
  const monthKey = `${yStr}-${mStr}`;
  const elapsedDays = Math.max(1, Math.min(31, Number(dStr) || 1));

  const byDate = new Map<string, DailySummaryRecord>();
  for (const s of summaries) {
    byDate.set(s.activityDate, s);
  }

  let totalPctSum = 0;
  let activeDays = 0;
  let fullDays = 0;
  const dailyBreakdown: MonthlyCommitmentReport["dailyBreakdown"] = [];

  for (let day = 1; day <= elapsedDays; day++) {
    const date = `${monthKey}-${String(day).padStart(2, "0")}`;
    const rec = byDate.get(date);
    const completedCount = Math.min(4, Math.max(0, rec?.completedCount ?? 0));
    const totalGoals = rec?.totalGoals ?? 4;
    const pct = rec ? Math.min(100, Math.max(0, rec.completionPct)) : 0;
    const stage = Math.min(4, Math.max(0, completedCount)) as 0 | 1 | 2 | 3 | 4;

    totalPctSum += pct;
    if (completedCount >= 1) activeDays++;
    if (completedCount >= totalGoals || pct >= 100) fullDays++;

    dailyBreakdown.push({
      date,
      dayNumber: day,
      completedCount,
      totalGoals,
      pct,
      stage,
    });
  }

  const commitmentPct = Math.round(totalPctSum / elapsedDays);
  const tier = getMonthlyCommitmentTier(commitmentPct);

  return {
    monthKey,
    elapsedDays,
    activeDays,
    fullDays,
    commitmentPct,
    tier,
    dailyBreakdown,
  };
}

export interface AchievementDefinition {
  code: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  {
    code: "first_full_day",
    titleEn: "First Full Activity Day",
    titleAr: "أول يوم نشاط مكتمل",
    descriptionEn: "Completed all 4 daily activity goals in one day.",
    descriptionAr: "إكمال جميع أهداف النشاط اليومية الأربعة في يوم واحد.",
  },
  {
    code: "streak_3",
    titleEn: "3-Day Activity Streak",
    titleAr: "سلسلة 3 أيام متتالية",
    descriptionEn: "Achieved 3 consecutive full 4/4 activity days.",
    descriptionAr: "تحقيق 3 أيام متتالية مكتملة النشاط (4/4).",
  },
  {
    code: "streak_7",
    titleEn: "7-Day Activity Streak",
    titleAr: "سلسلة 7 أيام متتالية",
    descriptionEn: "Achieved a full week of consecutive 4/4 activity days.",
    descriptionAr: "إتمام أسبوع كامل متواصل من أيام النشاط المكتملة (4/4).",
  },
  {
    code: "streak_14",
    titleEn: "14-Day Activity Streak",
    titleAr: "سلسلة 14 يوماً متتالية",
    descriptionEn: "Achieved 14 consecutive full activity days.",
    descriptionAr: "تحقيق 14 يوماً متتالياً من النشاط المكتمل.",
  },
  {
    code: "streak_30",
    titleEn: "30-Day Activity Streak",
    titleAr: "سلسلة 30 يوماً متتالية",
    descriptionEn: "Achieved 30 consecutive full activity days.",
    descriptionAr: "تحقيق شهر كامل (30 يوماً متتالياً) من النشاط المكتمل.",
  },
  {
    code: "consistent_nutrition_week",
    titleEn: "First Week of Consistent Nutrition Tracking",
    titleAr: "أول أسبوع من تتبّع التغذية المنتظم",
    descriptionEn: "Logged meals on at least 5 days within a 7-day window.",
    descriptionAr: "تسجيل الوجبات في 5 أيام على الأقل خلال أسبوع واحد.",
  },
];

/**
 * Returns YYYY-MM-DD in the user's IANA timezone (defaults safely to Asia/Beirut or UTC).
 */
export function getLocalDateString(timezone?: string | null, date = new Date()): string {
  const tz = timezone && timezone.trim() ? timezone.trim() : "Asia/Beirut";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Adds/subtracts calendar days on a pure YYYY-MM-DD string without DST drift.
 */
export function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d + deltaDays);
  return new Date(utc).toISOString().slice(0, 10);
}

/**
 * Computes current streak, longest streak, weekly stats, and 30-day calendar history.
 * Strict rules:
 * - Only days where all 4 goals are completed (`qualifiesForStreak === true`) extend a streak.
 * - Any missed day or partial day (`0/4..3/4`) breaks the streak.
 * - If today is not yet 4/4, currentStreak preserves the active streak ending yesterday (so users
 *   don't lose their streak at 8:00 AM before completing today's goals!), and resets to 0 once
 *   yesterday was missed or partial.
 */
export function computeStreakStats(
  summaries: DailySummaryRecord[],
  todayDate: string,
  calendarLength = 30
): StreakStats {
  const byDate = new Map<string, DailySummaryRecord>();
  for (const s of summaries) {
    byDate.set(s.activityDate, s);
  }

  // 1. Total fully completed days & longest streak across entire recorded history
  const qualifiedDates = summaries
    .filter((s) => s.qualifiesForStreak && s.allGoalsCompleted)
    .map((s) => s.activityDate)
    .sort();

  const totalCompletedDays = qualifiedDates.length;
  let longestStreak = 0;
  let running = 0;
  let prevDate: string | null = null;

  for (const d of qualifiedDates) {
    if (prevDate && shiftDateString(prevDate, 1) === d) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevDate = d;
  }

  // 2. Current streak relative to todayDate (in user's timezone)
  const todayQualified = Boolean(byDate.get(todayDate)?.qualifiesForStreak);
  const yesterdayDate = shiftDateString(todayDate, -1);
  const yesterdayQualified = Boolean(byDate.get(yesterdayDate)?.qualifiesForStreak);

  let currentStreak = 0;
  if (todayQualified) {
    let cursor = todayDate;
    while (byDate.get(cursor)?.qualifiesForStreak) {
      currentStreak += 1;
      cursor = shiftDateString(cursor, -1);
    }
  } else if (yesterdayQualified) {
    // Still in progress today; active streak from yesterday remains alive until day ends
    let cursor = yesterdayDate;
    while (byDate.get(cursor)?.qualifiesForStreak) {
      currentStreak += 1;
      cursor = shiftDateString(cursor, -1);
    }
  }

  // 3. Weekly stats (last 7 days including today)
  let weeklyCompletedDays = 0;
  let weeklyPctSum = 0;
  for (let i = 0; i < 7; i++) {
    const d = shiftDateString(todayDate, -i);
    const rec = byDate.get(d);
    if (rec?.allGoalsCompleted) weeklyCompletedDays += 1;
    weeklyPctSum += rec?.completionPct ?? 0;
  }
  const weeklyAvgCompletionPct = Math.round(weeklyPctSum / 7);

  // 4. Monthly / 30-day calendar history (oldest -> newest)
  const calendarDays = [];
  for (let i = calendarLength - 1; i >= 0; i--) {
    const d = shiftDateString(todayDate, -i);
    const rec = byDate.get(d);
    calendarDays.push({
      date: d,
      completedCount: rec?.completedCount ?? 0,
      totalGoals: rec?.totalGoals ?? 4,
      completionPct: rec?.completionPct ?? 0,
      allGoalsCompleted: Boolean(rec?.allGoalsCompleted),
      isRecoveryDay: Boolean(rec?.isRecoveryDay),
    });
  }

  return {
    currentStreak,
    longestStreak,
    totalCompletedDays,
    weeklyCompletedDays,
    weeklyAvgCompletionPct,
    calendarDays,
  };
}

/**
 * Computes measurable daily & weekly challenges from persisted activity + meal data.
 */
export function buildChallengesProgress(params: {
  primarySport?: string | null;
  todayCompletedCount: number;
  todayHasSportTraining: boolean;
  todayMealCount: number;
  todayCalories: number;
  todayProtein: number;
  calorieTarget: number;
  proteinTarget: number;
  weeklyTrainingSessions: number;
  weeklyFullActivityDays: number;
  weeklyMealLoggedDays: number;
  weeklySportSessions: number;
}): ChallengeItem[] {
  const sport = getSportDefinition(params.primarySport);
  const withinCalorieBand =
    params.todayMealCount > 0 &&
    params.todayCalories >= Math.round(params.calorieTarget * 0.75) &&
    params.todayCalories <= Math.round(params.calorieTarget * 1.1);

  const clampPct = (cur: number, tgt: number) =>
    Math.min(100, Math.round((Math.max(0, cur) / Math.max(1, tgt)) * 100));

  return [
    // Daily Challenges
    {
      id: "daily_4_activities",
      scope: "daily",
      titleEn: "Light the Full Daily Flame (4/4)",
      titleAr: "أشعل اللهب الكامل اليوم (4/4)",
      descriptionEn: "Complete 1 physical activity + hit your daily protein, carbs, and fat targets.",
      descriptionAr: "أنجز نشاطاً بدنياً واحداً + كفّ احتياجك اليومي من البروتين والكارب والدهون.",
      current: params.todayCompletedCount,
      target: 4,
      completed: params.todayCompletedCount >= 4,
      pct: clampPct(params.todayCompletedCount, 4),
    },
    {
      id: "daily_sport_session",
      scope: "daily",
      titleEn: `Complete a ${sport.nameEn} Session`,
      titleAr: `أنجز حصة ${sport.nameAr}`,
      descriptionEn: `Log your sport-specific training or active recovery for ${sport.nameEn}.`,
      descriptionAr: `سجّل تدريبك المخصص لرياضة ${sport.nameAr} أو جلسة الاستشفاء.`,
      current: params.todayHasSportTraining ? 1 : 0,
      target: 1,
      completed: params.todayHasSportTraining,
      pct: params.todayHasSportTraining ? 100 : 0,
    },
    {
      id: "daily_log_meals",
      scope: "daily",
      titleEn: "Log Your Daily Meals",
      titleAr: "سجّل وجباتك اليومية",
      descriptionEn: "Track at least 3 meals today for accurate daily macro totals.",
      descriptionAr: "سجّل 3 وجبات على الأقل اليوم لحساب إجمالي السعرات والماكروز بدقة.",
      current: Math.min(params.todayMealCount, 3),
      target: 3,
      completed: params.todayMealCount >= 3,
      pct: clampPct(params.todayMealCount, 3),
    },
    {
      id: "daily_protein_target",
      scope: "daily",
      titleEn: "Reach Daily Protein Target",
      titleAr: "حقق هدف البروتين اليومي",
      descriptionEn: `Hit at least 90% of your ${params.proteinTarget}g personalized protein goal.`,
      descriptionAr: `بلوغ 90% على الأقل من هدف البروتين المخصص لك (${params.proteinTarget} غ).`,
      current: Math.round(params.todayProtein),
      target: Math.round(params.proteinTarget * 0.9),
      completed: params.todayProtein >= params.proteinTarget * 0.9,
      pct: clampPct(params.todayProtein, params.proteinTarget),
    },
    {
      id: "daily_calorie_balance",
      scope: "daily",
      titleEn: "Stay Within Personalized Calorie Target",
      titleAr: "التزم ضمن هدف السعرات المخصص",
      descriptionEn: `Keep today's intake balanced around ${params.calorieTarget} kcal (75%–110%).`,
      descriptionAr: `حافظ على سعرات اليوم متوازنة حول ${params.calorieTarget} سعرة (75%–110%).`,
      current: Math.round(params.todayCalories),
      target: params.calorieTarget,
      completed: withinCalorieBand,
      pct: clampPct(params.todayCalories, params.calorieTarget),
    },
    // Weekly Challenges
    {
      id: "weekly_3_training_sessions",
      scope: "weekly",
      titleEn: "Complete 3 Training Sessions This Week",
      titleAr: "أكمل 3 جلسات تدريب هذا الأسبوع",
      descriptionEn: "Log 3 sport, strength, or cardio sessions across the past 7 days.",
      descriptionAr: "سجّل 3 جلسات رياضية أو قوة أو كارديو خلال آخر 7 أيام.",
      current: Math.min(params.weeklyTrainingSessions, 3),
      target: 3,
      completed: params.weeklyTrainingSessions >= 3,
      pct: clampPct(params.weeklyTrainingSessions, 3),
    },
    {
      id: "weekly_4_full_days",
      scope: "weekly",
      titleEn: "4 Full Activity Days This Week",
      titleAr: "4 أيام نشاط مكتملة هذا الأسبوع",
      descriptionEn: "Reach 4/4 completed goals on 4 days this week (allowing rest days).",
      descriptionAr: "أنجز 4/4 من الأهداف في 4 أيام هذا الأسبوع مع مراعاة أيام الراحة.",
      current: Math.min(params.weeklyFullActivityDays, 4),
      target: 4,
      completed: params.weeklyFullActivityDays >= 4,
      pct: clampPct(params.weeklyFullActivityDays, 4),
    },
    {
      id: "weekly_consistent_meals",
      scope: "weekly",
      titleEn: "Consistent Meal Logging (5 Days)",
      titleAr: "انتظام تسجيل الوجبات (5 أيام)",
      descriptionEn: "Log at least one meal on 5 separate days over the last 7 days.",
      descriptionAr: "سجّل وجبة واحدة على الأقل في 5 أيام مختلفة خلال الأسبوع.",
      current: Math.min(params.weeklyMealLoggedDays, 5),
      target: 5,
      completed: params.weeklyMealLoggedDays >= 5,
      pct: clampPct(params.weeklyMealLoggedDays, 5),
    },
    {
      id: "weekly_sport_focus",
      scope: "weekly",
      titleEn: `${sport.nameEn} Weekly Focus (3 Sessions)`,
      titleAr: `تحدي ${sport.nameAr} الأسبوعي (3 حصص)`,
      descriptionEn: `Complete 3 dedicated ${sport.nameEn} sessions this week.`,
      descriptionAr: `أكمل 3 حصص مخصصة لرياضة ${sport.nameAr} خلال هذا الأسبوع.`,
      current: Math.min(params.weeklySportSessions, 3),
      target: 3,
      completed: params.weeklySportSessions >= 3,
      pct: clampPct(params.weeklySportSessions, 3),
    },
  ];
}

export function evaluateEligibleAchievements(params: {
  totalCompletedDays: number;
  longestStreak: number;
  weeklyMealLoggedDays: number;
}): AchievementDefinition[] {
  const unlocked: AchievementDefinition[] = [];
  const add = (code: string) => {
    const def = ACHIEVEMENT_CATALOG.find((a) => a.code === code);
    if (def) unlocked.push(def);
  };

  if (params.totalCompletedDays >= 1) add("first_full_day");
  if (params.longestStreak >= 3) add("streak_3");
  if (params.longestStreak >= 7) add("streak_7");
  if (params.longestStreak >= 14) add("streak_14");
  if (params.longestStreak >= 30) add("streak_30");
  if (params.weeklyMealLoggedDays >= 5) add("consistent_nutrition_week");

  return unlocked;
}
