import { getSportDefinition } from "@/lib/nutrition/sports-engine";

export const ACTIVITY_CATEGORIES = [
  "sport_training",
  "strength",
  "cardio",
  "daily_movement",
] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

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
      titleEn: "Complete 4 Daily Activity Goals",
      titleAr: "أكمل أهداف النشاط الأربعة اليوم",
      descriptionEn: "Finish all 4 configured daily activity circles to light the full flame.",
      descriptionAr: "أنجز دوائر النشاط الأربع لإشعال اللهب الكامل وتسجيل يوم سلسلة.",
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
