import { z } from "zod";
import { getLocalDateString, shiftDateString } from "@/lib/activity/activity-engine";

/**
 * Active notification categories backed strictly by existing MIZANA features.
 * Water logging is not active in Mizan 2.0 yet and is kept inactive/excluded until a water tracker exists.
 */
export const ACTIVE_NOTIFICATION_CATEGORIES = [
  "meal_reminder",
  "nutrition_progress",
  "protein_goal",
  "calorie_goal",
  "exercise_activity",
  "weekly_progress",
  "achievement",
  "inactivity_reengagement",
  "ai_suggestion",
  "account_system",
] as const;

export type NotificationCategory = (typeof ACTIVE_NOTIFICATION_CATEGORIES)[number];

export const UNSUPPORTED_NOTIFICATION_CATEGORIES = ["water_reminder"] as const;

export type NotificationLocale = "ar" | "en";
export type NotificationPriority = "low" | "normal" | "high" | "critical";

export interface NotificationPreferences {
  inAppEnabled: boolean;
  pushEnabled: boolean;
  language: NotificationLocale;
  quietHoursStart: number; // 0..23 local hour (default 22)
  quietHoursEnd: number; // 0..23 local hour (default 8)
  maxDailyNotifications: number; // 1..6 (default 3)
  minHoursBetweenNotifications: number; // 1..12 (default 3)
  preferredBreakfastHour: number; // 5..12 (default 9)
  preferredLunchHour: number; // 11..17 (default 14)
  preferredDinnerHour: number; // 17..22 (default 20)
  motivationalEnabled: boolean;
  weeklySummaryEnabled: boolean;
  exerciseRemindersEnabled: boolean;
  mealRemindersEnabled: boolean;
  disabledCategories: NotificationCategory[];
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  inAppEnabled: true,
  pushEnabled: false, // Conservative opt-in default
  language: "ar",
  quietHoursStart: 22,
  quietHoursEnd: 8,
  maxDailyNotifications: 3,
  minHoursBetweenNotifications: 3,
  preferredBreakfastHour: 9,
  preferredLunchHour: 14,
  preferredDinnerHour: 20,
  motivationalEnabled: true,
  weeklySummaryEnabled: true,
  exerciseRemindersEnabled: true,
  mealRemindersEnabled: true,
  disabledCategories: [],
};

export const notificationPreferencesSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  language: z.enum(["ar", "en"]).optional(),
  quietHoursStart: z.number().int().min(0).max(23).optional(),
  quietHoursEnd: z.number().int().min(0).max(23).optional(),
  maxDailyNotifications: z.number().int().min(1).max(6).optional(),
  minHoursBetweenNotifications: z.number().int().min(1).max(12).optional(),
  preferredBreakfastHour: z.number().int().min(5).max(12).optional(),
  preferredLunchHour: z.number().int().min(11).max(17).optional(),
  preferredDinnerHour: z.number().int().min(17).max(22).optional(),
  motivationalEnabled: z.boolean().optional(),
  weeklySummaryEnabled: z.boolean().optional(),
  exerciseRemindersEnabled: z.boolean().optional(),
  mealRemindersEnabled: z.boolean().optional(),
  disabledCategories: z.array(z.enum(ACTIVE_NOTIFICATION_CATEGORIES)).max(10).optional(),
});

export interface MealSnapshot {
  mealType: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  loggedDate: string; // YYYY-MM-DD
  createdAt: Date | string;
}

export interface ActivitySnapshot {
  activityDate: string; // YYYY-MM-DD
  category: string;
  durationMinutes: number;
  isRecovery?: boolean;
  completedAt: Date | string;
}

export interface RecentNotificationRecord {
  id: string;
  category: NotificationCategory;
  dedupeKey: string;
  createdAt: Date | string;
  readAt: Date | string | null;
  clickedAt?: Date | string | null;
}

export interface UserNotificationContext {
  userId: string;
  userName?: string | null;
  now?: Date;
  timezone?: string | null;
  preferences: NotificationPreferences;
  goal: string;
  primarySport?: string | null;
  targets: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  todayMeals: MealSnapshot[];
  recentMeals14d: MealSnapshot[];
  todayActivities: ActivitySnapshot[];
  recentActivities14d: ActivitySnapshot[];
  dailyGoalsCompletedCount?: number; // 0..4 flame rings
  dailyGoalsTotal?: number;
  recentNotifications7d: RecentNotificationRecord[];
  lastAppEngagementAt?: Date | string | null;
}

export interface NotificationCandidate {
  category: NotificationCategory;
  priority: NotificationPriority;
  dedupeKey: string;
  title: string;
  body: string;
  actionUrl: string;
  reasonCode: string;
  requiresAiEnhancement: boolean;
  safePushBody: string; // Privacy-safe lock-screen body (never exposes sensitive medical/detailed data)
  factualContext: Record<string, string | number | boolean>;
}

export interface WeeklyBehaviorSummary {
  windowStart: string;
  windowEnd: string;
  daysWithMeals: number;
  prevWeekDaysWithMeals: number;
  completeLoggingDays: number;
  avgProteinCompleteDays: number | null;
  avgCaloriesCompleteDays: number | null;
  proteinTarget: number;
  calorieTarget: number;
  workoutSessions7d: number;
  prevWeekWorkoutSessions: number;
  droppedOffLast2Days: boolean;
  inactiveDaysCount: number;
  hasMeaningfulInsight: boolean;
}

export interface TimingDecision {
  allowed: boolean;
  reason: string;
  localDate: string;
  localHour: number;
  sentTodayCount: number;
  effectiveCooldownHours: number;
  ignoredCategoryCount: number;
}

/**
 * Safely returns local hour (0..23) for a given IANA timezone.
 */
export function getLocalHour(timezone?: string | null, date: Date = new Date()): number {
  const tz = timezone && timezone.trim().length > 0 ? timezone.trim() : "Asia/Beirut";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const raw = Number(parts.find((p) => p.type === "hour")?.value ?? "12");
    return Number.isFinite(raw) ? raw % 24 : 12;
  } catch {
    return date.getUTCHours();
  }
}

/**
 * Safely returns local day of week (0 = Sunday .. 6 = Saturday) in user's timezone.
 */
export function getLocalDayOfWeek(timezone?: string | null, date: Date = new Date()): number {
  const tz = timezone && timezone.trim().length > 0 ? timezone.trim() : "Asia/Beirut";
  try {
    const shortDay = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
    }).format(date);
    const map: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return map[shortDay] ?? date.getUTCDay();
  } catch {
    return date.getUTCDay();
  }
}

/**
 * Checks whether a local hour falls inside quiet hours (supports wrap-around e.g. 22 -> 8).
 */
export function isWithinQuietHours(
  localHour: number,
  quietStart: number,
  quietEnd: number
): boolean {
  if (quietStart === quietEnd) return false;
  if (quietStart > quietEnd) {
    return localHour >= quietStart || localHour < quietEnd;
  }
  return localHour >= quietStart && localHour < quietEnd;
}

/**
 * Learns the user's typical meal logging hour for a given mealType from the past 14 days.
 * Falls back cleanly to the user's configured preferred meal hour when history is sparse.
 */
export function inferPreferredMealHour(
  recentMeals: MealSnapshot[],
  mealType: "breakfast" | "lunch" | "dinner",
  fallbackHour: number,
  timezone?: string | null
): number {
  const matching = recentMeals.filter((m) => m.mealType === mealType);
  if (matching.length < 2) return fallbackHour;
  const hours = matching
    .map((m) => getLocalHour(timezone, new Date(m.createdAt)))
    .filter((h) => Number.isFinite(h));
  if (hours.length < 2) return fallbackHour;
  const avg = Math.round(hours.reduce((s, h) => s + h, 0) / hours.length);
  if (mealType === "breakfast") return Math.min(12, Math.max(6, avg));
  if (mealType === "lunch") return Math.min(17, Math.max(11, avg));
  return Math.min(21, Math.max(17, avg));
}

/**
 * Checks whether a category is enabled by the user's preferences.
 */
export function isCategoryAllowedByPreferences(
  category: NotificationCategory,
  prefs: NotificationPreferences
): boolean {
  if (category === "account_system") return true;
  if (!prefs.inAppEnabled && !prefs.pushEnabled) return false;
  if (prefs.disabledCategories.includes(category)) return false;

  if (category === "meal_reminder" && !prefs.mealRemindersEnabled) return false;
  if (category === "exercise_activity" && !prefs.exerciseRemindersEnabled) return false;
  if (category === "weekly_progress" && !prefs.weeklySummaryEnabled) return false;
  if (
    (category === "achievement" ||
      category === "inactivity_reengagement" ||
      category === "ai_suggestion") &&
    !prefs.motivationalEnabled
  ) {
    return false;
  }
  return true;
}

/**
 * Anti-spam, quiet-hours, cooldown, duplicate, and ignored-frequency gate.
 */
export function evaluateTimingAndAntiSpam(params: {
  category: NotificationCategory;
  dedupeKey: string;
  priority: NotificationPriority;
  preferences: NotificationPreferences;
  recentNotifications7d: RecentNotificationRecord[];
  timezone?: string | null;
  now?: Date;
}): TimingDecision {
  const now = params.now ?? new Date();
  const localDate = getLocalDateString(params.timezone, now);
  const localHour = getLocalHour(params.timezone, now);
  const prefs = params.preferences;

  if (!isCategoryAllowedByPreferences(params.category, prefs)) {
    return {
      allowed: false,
      reason: "disabled_by_user_preference",
      localDate,
      localHour,
      sentTodayCount: 0,
      effectiveCooldownHours: prefs.minHoursBetweenNotifications,
      ignoredCategoryCount: 0,
    };
  }

  // Exact idempotent duplicate check
  if (params.recentNotifications7d.some((n) => n.dedupeKey === params.dedupeKey)) {
    return {
      allowed: false,
      reason: "duplicate_dedupe_key",
      localDate,
      localHour,
      sentTodayCount: 0,
      effectiveCooldownHours: prefs.minHoursBetweenNotifications,
      ignoredCategoryCount: 0,
    };
  }

  // Quiet hours enforcement (only critical account_system alerts may bypass quiet hours)
  if (
    params.priority !== "critical" &&
    isWithinQuietHours(localHour, prefs.quietHoursStart, prefs.quietHoursEnd)
  ) {
    return {
      allowed: false,
      reason: "quiet_hours",
      localDate,
      localHour,
      sentTodayCount: 0,
      effectiveCooldownHours: prefs.minHoursBetweenNotifications,
      ignoredCategoryCount: 0,
    };
  }

  const sentToday = params.recentNotifications7d.filter(
    (n) => getLocalDateString(params.timezone, new Date(n.createdAt)) === localDate
  );

  // Daily frequency cap (critical system alerts still pass)
  if (params.priority !== "critical" && sentToday.length >= prefs.maxDailyNotifications) {
    return {
      allowed: false,
      reason: "daily_limit_reached",
      localDate,
      localHour,
      sentTodayCount: sentToday.length,
      effectiveCooldownHours: prefs.minHoursBetweenNotifications,
      ignoredCategoryCount: 0,
    };
  }

  // Count recent unread/unclicked notifications in the same category to gently adapt frequency
  const sameCategoryRecent = params.recentNotifications7d.filter(
    (n) => n.category === params.category
  );
  const ignoredCategoryCount = sameCategoryRecent.filter(
    (n) => !n.readAt && !n.clickedAt
  ).length;

  // Frequency adaptation: if user ignored 2+ similar notifications, progressively extend cooldown
  const adaptationMultiplier =
    ignoredCategoryCount >= 3 ? 3 : ignoredCategoryCount === 2 ? 2 : 1;
  const effectiveCooldownHours = prefs.minHoursBetweenNotifications * adaptationMultiplier;

  // Minimum time between ANY two non-critical notifications
  if (params.priority !== "critical" && params.recentNotifications7d.length > 0) {
    const mostRecentMs = Math.max(
      ...params.recentNotifications7d.map((n) => new Date(n.createdAt).getTime())
    );
    const hoursSinceLastAny = (now.getTime() - mostRecentMs) / (1000 * 60 * 60);
    if (hoursSinceLastAny < prefs.minHoursBetweenNotifications) {
      return {
        allowed: false,
        reason: "min_interval_cooldown",
        localDate,
        localHour,
        sentTodayCount: sentToday.length,
        effectiveCooldownHours,
        ignoredCategoryCount,
      };
    }
  }

  // Per-category adaptive cooldown (especially when user ignored similar messages)
  if (params.priority !== "critical" && sameCategoryRecent.length > 0) {
    const mostRecentCatMs = Math.max(
      ...sameCategoryRecent.map((n) => new Date(n.createdAt).getTime())
    );
    const hoursSinceLastCat = (now.getTime() - mostRecentCatMs) / (1000 * 60 * 60);
    const categoryCooldown =
      ignoredCategoryCount >= 2 ? Math.max(24, effectiveCooldownHours * 4) : effectiveCooldownHours;
    if (hoursSinceLastCat < categoryCooldown) {
      return {
        allowed: false,
        reason: ignoredCategoryCount >= 2 ? "adapted_ignored_cooldown" : "category_cooldown",
        localDate,
        localHour,
        sentTodayCount: sentToday.length,
        effectiveCooldownHours: categoryCooldown,
        ignoredCategoryCount,
      };
    }
  }

  return {
    allowed: true,
    reason: "allowed",
    localDate,
    localHour,
    sentTodayCount: sentToday.length,
    effectiveCooldownHours,
    ignoredCategoryCount,
  };
}

/**
 * Feature 4 — Weekly Behavior Intelligence (7d vs previous 7d)
 * Strictly distinguishes recorded data from unknown/unlogged days.
 */
export function analyzeWeeklyBehavior(params: {
  todayDate: string;
  recentMeals14d: MealSnapshot[];
  recentActivities14d: ActivitySnapshot[];
  targets: { calories: number; protein: number };
}): WeeklyBehaviorSummary {
  const weekStart = shiftDateString(params.todayDate, -6);
  const prevWeekStart = shiftDateString(params.todayDate, -13);
  const prevWeekEnd = shiftDateString(params.todayDate, -7);

  const curWeekMeals = params.recentMeals14d.filter(
    (m) => m.loggedDate >= weekStart && m.loggedDate <= params.todayDate
  );
  const prevWeekMeals = params.recentMeals14d.filter(
    (m) => m.loggedDate >= prevWeekStart && m.loggedDate <= prevWeekEnd
  );

  // Aggregate by local day
  const byDay = new Map<string, { calories: number; protein: number; count: number }>();
  for (const m of curWeekMeals) {
    const cur = byDay.get(m.loggedDate) ?? { calories: 0, protein: 0, count: 0 };
    cur.calories += Number(m.calories || 0);
    cur.protein += Number(m.protein || 0);
    cur.count += 1;
    byDay.set(m.loggedDate, cur);
  }

  const daysWithMeals = byDay.size;
  const prevWeekDaysWithMeals = new Set(prevWeekMeals.map((m) => m.loggedDate)).size;

  // Only compute calorie/protein averages on sufficiently complete days (>= 50% of calorie target or >= 2 meals)
  const completeDays = Array.from(byDay.values()).filter(
    (d) => d.count >= 2 || d.calories >= params.targets.calories * 0.5
  );
  const completeLoggingDays = completeDays.length;
  const avgProteinCompleteDays =
    completeDays.length >= 2
      ? Math.round(completeDays.reduce((s, d) => s + d.protein, 0) / completeDays.length)
      : null;
  const avgCaloriesCompleteDays =
    completeDays.length >= 2
      ? Math.round(completeDays.reduce((s, d) => s + d.calories, 0) / completeDays.length)
      : null;

  const curWeekActivities = params.recentActivities14d.filter(
    (a) => a.activityDate >= weekStart && a.activityDate <= params.todayDate
  );
  const prevWeekActivities = params.recentActivities14d.filter(
    (a) => a.activityDate >= prevWeekStart && a.activityDate <= prevWeekEnd
  );

  // Detect strong start followed by 2-day quiet gap (without assuming failure)
  const yesterday = shiftDateString(params.todayDate, -1);
  const twoDaysAgo = shiftDateString(params.todayDate, -2);
  const earlierDaysLogged = Array.from(byDay.keys()).filter(
    (d) => d < twoDaysAgo
  ).length;
  const droppedOffLast2Days =
    earlierDaysLogged >= 2 && !byDay.has(yesterday) && !byDay.has(twoDaysAgo) && !byDay.has(params.todayDate);

  // Count consecutive inactive days (neither meal nor activity recorded)
  let inactiveDaysCount = 0;
  const actDates = new Set(params.recentActivities14d.map((a) => a.activityDate));
  const mealDates = new Set(params.recentMeals14d.map((m) => m.loggedDate));
  for (let offset = 0; offset < 14; offset++) {
    const d = shiftDateString(params.todayDate, -offset);
    if (mealDates.has(d) || actDates.has(d)) break;
    inactiveDaysCount++;
  }

  const hasMeaningfulInsight =
    daysWithMeals >= 3 ||
    curWeekActivities.length >= 2 ||
    droppedOffLast2Days ||
    daysWithMeals - prevWeekDaysWithMeals >= 2;

  return {
    windowStart: weekStart,
    windowEnd: params.todayDate,
    daysWithMeals,
    prevWeekDaysWithMeals,
    completeLoggingDays,
    avgProteinCompleteDays,
    avgCaloriesCompleteDays,
    proteinTarget: params.targets.protein,
    calorieTarget: params.targets.calories,
    workoutSessions7d: curWeekActivities.length,
    prevWeekWorkoutSessions: prevWeekActivities.length,
    droppedOffLast2Days,
    inactiveDaysCount,
    hasMeaningfulInsight,
  };
}

/**
 * Evaluates the user's real recorded state and produces prioritized, personalized,
 * anti-spam-gated notification candidates (at most 1 highest-value candidate per evaluation cycle).
 */
export function evaluateSmartNotifications(ctx: UserNotificationContext): {
  selected: NotificationCandidate | null;
  suppressedReasons: string[];
  weeklySummary: WeeklyBehaviorSummary;
} {
  const now = ctx.now ?? new Date();
  const localDate = getLocalDateString(ctx.timezone, now);
  const localHour = getLocalHour(ctx.timezone, now);
  const localDow = getLocalDayOfWeek(ctx.timezone, now);
  const lang = ctx.preferences.language;
  const suppressedReasons: string[] = [];

  // Aggregate today's real recorded intake
  const todayCalories = Math.round(
    ctx.todayMeals.reduce((sum, m) => sum + Number(m.calories || 0), 0)
  );
  const todayProtein = Math.round(
    ctx.todayMeals.reduce((sum, m) => sum + Number(m.protein || 0), 0)
  );

  const calTarget = Math.max(1000, ctx.targets.calories || 2000);
  const proteinTarget = Math.max(40, ctx.targets.protein || 130);
  const calPct = Math.round((todayCalories / calTarget) * 100);
  const proteinPct = Math.round((todayProtein / proteinTarget) * 100);
  const remainingCalories = Math.max(0, calTarget - todayCalories);
  const remainingProtein = Math.max(0, proteinTarget - todayProtein);

  const mealTypesToday = new Set(ctx.todayMeals.map((m) => m.mealType));
  const weeklySummary = analyzeWeeklyBehavior({
    todayDate: localDate,
    recentMeals14d: ctx.recentMeals14d,
    recentActivities14d: ctx.recentActivities14d,
    targets: { calories: calTarget, protein: proteinTarget },
  });

  const breakfastHour = inferPreferredMealHour(
    ctx.recentMeals14d,
    "breakfast",
    ctx.preferences.preferredBreakfastHour,
    ctx.timezone
  );
  const dinnerHour = inferPreferredMealHour(
    ctx.recentMeals14d,
    "dinner",
    ctx.preferences.preferredDinnerHour,
    ctx.timezone
  );

  const rawCandidates: NotificationCandidate[] = [];
  const firstName = ctx.userName?.trim().split(/\s+/)[0] || "";
  const arName = firstName ? ` يا ${firstName}` : "";
  const enName = firstName ? `, ${firstName}` : "";

  // 1. FEATURE 2 — Scenario E: Daily Goals Achieved (verified real recorded data only!)
  const metMacros =
    ctx.todayMeals.length >= 2 &&
    calPct >= 85 &&
    calPct <= 115 &&
    proteinPct >= 95;
  const metAllRings =
    (ctx.dailyGoalsCompletedCount ?? 0) >= (ctx.dailyGoalsTotal ?? 4) &&
    ctx.todayMeals.length > 0;

  if (metMacros || metAllRings) {
    rawCandidates.push({
      category: "achievement",
      priority: "high",
      dedupeKey: `achievement:daily_goals:${localDate}`,
      title: lang === "ar" ? `إنجاز رائع اليوم${arName}! 💪` : `Daily goals achieved${enName}! 💪`,
      body:
        lang === "ar"
          ? `يا بطل${arName}! حققت أهدافك الغذائية اليوم. أنت قدها — استمر، كل يوم عم تقرب أكتر من هدفك! 💪`
          : `Awesome job${enName}! You hit your daily nutrition goals today. You've got this—every consistent day brings you closer! 💪`,
      safePushBody:
        lang === "ar"
          ? `يا بطل${arName}! حققت إنجازاً رائعاً في ميزانك اليوم 💪`
          : `Awesome job${enName}! You hit a daily milestone in Mizanak today 💪`,
      actionUrl: "/activity",
      reasonCode: "daily_goals_completed",
      requiresAiEnhancement: false,
      factualContext: {
        todayMealsCount: ctx.todayMeals.length,
        calPct,
        proteinPct,
      },
    });
  }

  // 2. FEATURE 3 — User recently completed a workout today (supportive recovery nudge)
  if (ctx.todayActivities.length > 0) {
    const latestAct = ctx.todayActivities[0];
    const minsAgo =
      (now.getTime() - new Date(latestAct.completedAt).getTime()) / (1000 * 60);
    if (minsAgo >= 0 && minsAgo <= 240) {
      rawCandidates.push({
        category: "exercise_activity",
        priority: "normal",
        dedupeKey: `exercise:completed:${localDate}:${latestAct.category}`,
        title: lang === "ar" ? "تمرين ممتاز اليوم! 🔥" : "Great workout today! 🔥",
        body:
          lang === "ar"
            ? "برافو عليك! تمرين ممتاز اليوم. خلينا نهتم بالتغذية والتعافي كمان."
            : "Great job on your workout today! Let's focus on nourishing nutrition and solid recovery.",
        safePushBody:
          lang === "ar"
            ? "برافو عليك على تمرينك اليوم! وقت الاهتمام بالتغذية والتعافي."
            : "Great job on your workout today! Time to focus on nutrition and recovery.",
        actionUrl: "/activity",
        reasonCode: "workout_completed_today",
        requiresAiEnhancement: false,
        factualContext: {
          activityCategory: latestAct.category,
          durationMinutes: latestAct.durationMinutes,
        },
      });
    }
  }

  // 3. FEATURE 4 — 7-day inactivity gentle re-engagement (never spams; respects quiet hours)
  if (
    weeklySummary.inactiveDaysCount >= 7 &&
    ctx.recentMeals14d.length === 0 &&
    ctx.recentActivities14d.length === 0 &&
    ctx.lastAppEngagementAt
  ) {
    const daysSinceApp =
      (now.getTime() - new Date(ctx.lastAppEngagementAt).getTime()) /
      (1000 * 60 * 60 * 24);
    if (daysSinceApp >= 7) {
      rawCandidates.push({
        category: "inactivity_reengagement",
        priority: "normal",
        dedupeKey: `inactivity:7d:${localDate.slice(0, 7)}:${Math.floor(Number(localDate.slice(8, 10)) / 7)}`,
        title: lang === "ar" ? "اشتقنالك في ميزانك 💚" : "We missed you on Mizanak 💚",
        body:
          lang === "ar"
            ? "صارلنا فترة ما شفناك! كل شي تمام؟ متى ما تحب، نرجع نكمّل رحلتك خطوة بخطوة بدون أي ضغط."
            : "It's been a week since your last visit—hope everything is going well! Whenever you're ready, we can pick up step by step.",
        safePushBody:
          lang === "ar"
            ? "اشتقنالك في ميزانك! متى ما تحب نرجع نكمل خطوة بخطوة 💚"
            : "We missed you on Mizanak! Pick up anytime at your own pace 💚",
        actionUrl: "/",
        reasonCode: "inactive_7_days",
        requiresAiEnhancement: false,
        factualContext: { inactiveDays: Math.round(daysSinceApp) },
      });
    }
  }

  // 4. FEATURE 2 — Scenario A: No meals logged yet today (at appropriate daytime window)
  if (ctx.todayMeals.length === 0 && localHour >= breakfastHour && localHour <= 19) {
    const isMorning = localHour < 13;
    rawCandidates.push({
      category: "meal_reminder",
      priority: "normal",
      dedupeKey: `meal_reminder:first_meal:${localDate}`,
      title:
        lang === "ar"
          ? isMorning
            ? "صباح الخير من ميزانك ❤️"
            : "كيف يومك اليوم؟"
          : isMorning
          ? "Good morning from Mizanak ❤️"
          : "How is your day going?",
      body:
        lang === "ar"
          ? isMorning
            ? "صباح الخير! شو أكلت اليوم؟ يلا خلينا نسجل أول وجبة ونحسبها سوا ❤️"
            : "لسه ما سجلنا أي وجبة اليوم. شو أكلت لحد هلق؟ خلينا نسجلها سوا بثوانٍ."
          : isMorning
          ? "Good morning! What have you eaten today? Let's log your first meal together!"
          : "You haven't logged a meal yet today. What have you had so far? Let's log it together!",
      safePushBody:
        lang === "ar"
          ? "شو أكلت اليوم؟ يلا نسجل أول وجبة سوا في ميزانك ❤️"
          : "What have you eaten today? Let's log your first meal together in Mizanak!",
      actionUrl: "/",
      reasonCode: "no_meals_logged_today",
      requiresAiEnhancement: false,
      factualContext: { localHour, breakfastHour },
    });
  }

  // 5. FEATURE 2 — Scenario D: Approaching or gently over calorie target (ZERO shaming!)
  if (ctx.todayMeals.length >= 1 && calPct >= 80 && calPct <= 100 && !metMacros) {
    rawCandidates.push({
      category: "calorie_goal",
      priority: "normal",
      dedupeKey: `calorie_goal:approaching:${localDate}`,
      title: lang === "ar" ? "قربنا من هدف السعرات 🎯" : "Approaching your daily target 🎯",
      body:
        lang === "ar"
          ? "قربنا من هدفنا اليوم! خلينا نشوف شو باقي من السعرات ونختار وجبتنا الجاية بذكاء."
          : "You're close to your daily target! Let's see what's left and pick your next meal thoughtfully.",
      safePushBody:
        lang === "ar"
          ? "قربت من هدفك اليومي في ميزانك! خلينا نختار وجبتك الجاية بذكاء."
          : "You're approaching your daily target in Mizanak! Plan your next meal thoughtfully.",
      actionUrl: "/",
      reasonCode: "approaching_calorie_target",
      requiresAiEnhancement: false,
      factualContext: { calPct, remainingCalories },
    });
  } else if (ctx.todayMeals.length >= 1 && calPct > 105 && localHour <= 21) {
    // Supportive, non-shaming human encouragement; NEVER encourages skipping meals or extreme restriction
    rawCandidates.push({
      category: "calorie_goal",
      priority: "low",
      dedupeKey: `calorie_goal:gentle_balance:${localDate}`,
      title:
        lang === "ar"
          ? `ما تستسلم${arName} — أنت قدها! 🌿`
          : `Keep going${enName} — you've got this! 🌿`,
      body:
        lang === "ar"
          ? `برافو على تسجيلك الصادق اليوم${arName}! ممكن يصير معك يوم هيك ونتجاوز الهدف شوي، وهذا طبيعي جداً—لو تمشي شوي زيادة اليوم وبكرة بيمشي الحال وبنرجع أقوى 💪`
          : `Great job staying honest with logging today${enName}! Days like this happen to everyone—a short light walk today if you feel up to it, and tomorrow is a fresh start. You've got this! 💪`,
      safePushBody:
        lang === "ar"
          ? `ما تستسلم${arName}! أنت قدها — مشية خفيفة اليوم وبكرة يوم جديد في ميزانك 🌿`
          : `Keep going${enName}! You've got this—a fresh start awaits in Mizanak 🌿`,
      actionUrl: "/",
      reasonCode: "exceeded_calorie_target_supportive",
      requiresAiEnhancement: false,
      factualContext: { calPct },
    });
  }

  // 6. FEATURE 2 — Scenario C: Protein intake below target with sufficient food logged & daytime left
  if (
    ctx.todayMeals.length >= 2 &&
    calPct >= 35 &&
    calPct < 95 &&
    proteinPct < 75 &&
    localHour >= 13 &&
    localHour <= Math.min(20, dinnerHour)
  ) {
    rawCandidates.push({
      category: "protein_goal",
      priority: "normal",
      dedupeKey: `protein_goal:below_target:${localDate}`,
      title: lang === "ar" ? "فرصة نكمل هدف البروتين 💪" : "Room to boost your protein 💪",
      body:
        lang === "ar"
          ? "برافو على التزامك اليوم! لسه في مجال نكمل هدف البروتين. شو رأيك نضيف وجبة غنية بالبروتين؟"
          : "Great consistency today! There's still room to hit your protein target—how about a protein-rich meal or snack next?",
      safePushBody:
        lang === "ar"
          ? "برافو على التزامك اليوم! لسه في مجال نكمل هدفك الغذائي في ميزانك."
          : "Great consistency today! Check your nutrition progress in Mizanak.",
      actionUrl: "/foods",
      reasonCode: "protein_below_target",
      requiresAiEnhancement: true,
      factualContext: { proteinPct, remainingProtein, calPct, goal: ctx.goal },
    });
  }

  // 7. FEATURE 2 — Scenario B: Partial tracking (e.g. logged breakfast only, now afternoon/evening)
  if (
    ctx.todayMeals.length === 1 &&
    mealTypesToday.has("breakfast") &&
    !mealTypesToday.has("lunch") &&
    !mealTypesToday.has("dinner") &&
    calPct < 55 &&
    localHour >= Math.max(15, ctx.preferences.preferredLunchHour + 1) &&
    localHour <= 20
  ) {
    rawCandidates.push({
      category: "nutrition_progress",
      priority: "normal",
      dedupeKey: `nutrition_progress:partial_day:${localDate}`,
      title: lang === "ar" ? "برافو على تسجيل الفطور!" : "Great start logging breakfast!",
      body:
        lang === "ar"
          ? "برافو! عم تسجل وجباتك، بس خلينا نتأكد إننا ما نسينا باقي أكلك اليوم. شو كمان أكلت؟"
          : "Nice work logging earlier! Just checking in so we don't miss the rest of your day—what else have you had?",
      safePushBody:
        lang === "ar"
          ? "برافو! خلينا نتأكد ما نسينا نسجل باقي وجبات اليوم في ميزانك."
          : "Nice work logging earlier! Check in to update today's meals in Mizanak.",
      actionUrl: "/",
      reasonCode: "partial_meal_tracking",
      requiresAiEnhancement: false,
      factualContext: { loggedMealsCount: ctx.todayMeals.length, localHour },
    });
  }

  // 8. FEATURE 3 — Exercise Gap (no recorded workout for >= 3 days, with prior activity OR sport profile)
  const sortedActDates = Array.from(
    new Set(ctx.recentActivities14d.map((a) => a.activityDate))
  ).sort();
  const lastActDate = sortedActDates[sortedActDates.length - 1] ?? null;
  let daysSinceLastWorkout = 99;
  if (lastActDate) {
    const msDiff =
      new Date(`${localDate}T00:00:00Z`).getTime() -
      new Date(`${lastActDate}T00:00:00Z`).getTime();
    daysSinceLastWorkout = Math.max(0, Math.round(msDiff / (1000 * 60 * 60 * 24)));
  }

  const hasExerciseContext =
    lastActDate !== null ||
    (ctx.primarySport && ctx.primarySport !== "general_fitness");

  if (
    ctx.todayActivities.length === 0 &&
    hasExerciseContext &&
    daysSinceLastWorkout >= 3 &&
    localHour >= 10 &&
    localHour <= 19
  ) {
    rawCandidates.push({
      category: "exercise_activity",
      priority: "low",
      dedupeKey: `exercise:gap:${localDate}`,
      title: lang === "ar" ? "حركة خفيفة اليوم؟ 🚶" : "Ready for a light move today? 🚶",
      body:
        lang === "ar"
          ? "اشتقنالك بالنشاط! شو رأيك ترجع بحركة خفيفة اليوم؟ حتى المشي البسيط بداية ممتازة."
          : "Ready to get moving again? Even a little walk can be a great start!",
      safePushBody:
        lang === "ar"
          ? "اشتقنالك بالنشاط! حتى مشي خفيف اليوم بداية ممتازة."
          : "Ready to get moving again? Even a short walk is a great start!",
      actionUrl: "/activity",
      reasonCode: "exercise_gap_3_plus_days",
      requiresAiEnhancement: false,
      factualContext: {
        daysSinceLastWorkout: Math.min(daysSinceLastWorkout, 14),
      },
    });
  } else if (
    weeklySummary.workoutSessions7d >= 3 &&
    localHour >= 10 &&
    localHour <= 20
  ) {
    rawCandidates.push({
      category: "exercise_activity",
      priority: "normal",
      dedupeKey: `exercise:consistent_week:${weeklySummary.windowStart}`,
      title: lang === "ar" ? "أسبوع نشيط ورائع! 🌟" : "Awesome active week! 🌟",
      body:
        lang === "ar"
          ? "أسبوع رائع! نشاطك عم يتحسن، حافظ على الاستمرارية."
          : "What a great week! Your activity consistency is looking strong—keep it up!",
      safePushBody:
        lang === "ar"
          ? "أسبوع رائع من النشاط في ميزانك! حافظ على الاستمرارية 🌟"
          : "Great active week in Mizanak! Keep up the consistency 🌟",
      actionUrl: "/activity",
      reasonCode: "consistent_exercise_week",
      requiresAiEnhancement: false,
      factualContext: { workoutSessions7d: weeklySummary.workoutSessions7d },
    });
  }

  // 9. FEATURE 4 — Weekly Behavioral Summary (Sunday/Monday or drop-off detection, backed by actual meal records)
  if (
    weeklySummary.hasMeaningfulInsight &&
    (weeklySummary.daysWithMeals >= 3 || weeklySummary.droppedOffLast2Days) &&
    (localDow === 0 || localDow === 1 || weeklySummary.droppedOffLast2Days) &&
    localHour >= 10 &&
    localHour <= 20
  ) {
    let bodyAr: string;
    let bodyEn: string;
    if (weeklySummary.droppedOffLast2Days) {
      bodyAr =
        "لاحظنا إنك كنت ملتزم بالبداية، بس آخر يومين ما سجلت وجباتك. كل شي تمام؟ منرجع نكمل سوا؟";
      bodyEn =
        "You started the week strong and took a quiet pause the last couple of days. Everything okay? Ready to pick back up together?";
    } else {
      bodyAr = `أسبوعك كان حلو! سجلت وجباتك ${weeklySummary.daysWithMeals} أيام من أصل 7، وعم تتحسن باستمراريتك. خلينا نخلي الأسبوع الجاي أفضل!`;
      bodyEn = `Nice week! You logged meals on ${weeklySummary.daysWithMeals} out of 7 days and kept building momentum. Let's make next week even better!`;
    }
    rawCandidates.push({
      category: "weekly_progress",
      priority: "normal",
      dedupeKey: `weekly_progress:${weeklySummary.windowStart}:${weeklySummary.droppedOffLast2Days ? "dropoff" : "summary"}`,
      title: lang === "ar" ? "ملخص أسبوعك في ميزانك 📊" : "Your weekly Mizanak insight 📊",
      body: lang === "ar" ? bodyAr : bodyEn,
      safePushBody:
        lang === "ar"
          ? "ملخص أسبوعك الغذائي والرياضي جاهز في ميزانك 📊"
          : "Your weekly Mizanak progress insight is ready 📊",
      actionUrl: "/activity",
      reasonCode: weeklySummary.droppedOffLast2Days
        ? "weekly_dropoff_checkin"
        : "weekly_summary",
      requiresAiEnhancement: true,
      factualContext: {
        daysWithMeals: weeklySummary.daysWithMeals,
        workoutSessions7d: weeklySummary.workoutSessions7d,
        droppedOffLast2Days: weeklySummary.droppedOffLast2Days,
      },
    });
  }

  // 10. Monthly Progress Recap (strictly once per month on day 1 of the month -> links directly to /activity)
  const dayOfMonth = Number(localDate.slice(8, 10)) || 1;
  const monthKey = localDate.slice(0, 7);
  if (
    dayOfMonth === 1 &&
    (weeklySummary.daysWithMeals >= 1 || weeklySummary.workoutSessions7d >= 1) &&
    localHour >= 10 &&
    localHour <= 20
  ) {
    rawCandidates.push({
      category: "weekly_progress",
      priority: "low",
      dedupeKey: `monthly_progress:recap:${monthKey}`,
      title: lang === "ar" ? "محصلة شهرك جاهزة في ميزانك! 🗓️" : "Your monthly Mizanak recap is ready! 🗓️",
      body:
        lang === "ar"
          ? "تعال شوف نسبة التزامك الشهرية وتقدّمك هذا الشهر في لوحة الإنجازات والشعلة!"
          : "Come check your monthly commitment percentage and progress on your Achievements dashboard!",
      safePushBody:
        lang === "ar"
          ? "محصلة التزامك الشهرية جاهزة الآن في ميزانك 🗓️"
          : "Your monthly progress recap is ready in Mizanak 🗓️",
      actionUrl: "/activity",
      reasonCode: "monthly_progress_recap",
      requiresAiEnhancement: false,
      factualContext: {
        daysWithMeals: weeklySummary.daysWithMeals,
        workoutSessions7d: weeklySummary.workoutSessions7d,
      },
    });
  }

  // 11. Interval Post-Meal Follow-up (2 to 3.5 hours after the latest meal, before quiet hours)
  // Placed after exercise-gap & monthly recap so milestone alerts keep priority when eligible.
  if (
    ctx.todayMeals.length >= 1 &&
    ctx.todayMeals.length <= 4 &&
    calPct < 90 &&
    localHour >= 9 &&
    localHour < ctx.preferences.quietHoursStart &&
    localHour <= 20
  ) {
    const latestMealMs = ctx.todayMeals.reduce((latest, m) => {
      const ts = new Date(m.createdAt).getTime();
      return Number.isFinite(ts) && ts > latest ? ts : latest;
    }, 0);
    const hoursSinceLastMeal =
      latestMealMs > 0 ? (now.getTime() - latestMealMs) / (1000 * 60 * 60) : -1;

    if (hoursSinceLastMeal >= 2.0 && hoursSinceLastMeal <= 3.5) {
      rawCandidates.push({
        category: "meal_reminder",
        priority: "low",
        dedupeKey: `meal_reminder:post_meal_followup:${localDate}:${ctx.todayMeals.length}`,
        title: lang === "ar" ? "متابعة سريعة من ميزانك 💧" : "Quick Mizanak check-in 💧",
        body:
          lang === "ar"
            ? "عدّت ساعتين وشوي على آخر وجبة—لا تنسَ شرب الماء! شو ناوي تكون وجبتك الجاية؟"
            : "It's been 2–3 hours since your last meal—remember to hydrate! Ready to plan or log your next meal?",
        safePushBody:
          lang === "ar"
            ? "عدّت ساعتين على آخر وجبة—لا تنسَ الماء وخطط لوجبتك الجاية 💧"
            : "2–3 hours since your last meal—stay hydrated and check your next meal 💧",
        actionUrl: "/",
        reasonCode: "post_meal_followup_2_3h",
        requiresAiEnhancement: false,
        factualContext: {
          hoursSinceLastMeal: Math.round(hoursSinceLastMeal * 10) / 10,
          todayMealsCount: ctx.todayMeals.length,
          remainingCalories,
        },
      });
    }
  }

  // 12. End-of-Day Human Motivation & Bounce-Back Support (19:00 .. < quietHoursStart)
  // Fires gently in the evening when goals aren't 100% finished yet so the user feels supported by a real coach
  if (
    !metMacros &&
    !metAllRings &&
    localHour >= 19 &&
    localHour < ctx.preferences.quietHoursStart &&
    localHour <= 21 &&
    (ctx.todayMeals.length >= 1 || ctx.todayActivities.length >= 1 || ctx.recentMeals14d.length >= 1)
  ) {
    const needsLightWalk = ctx.todayActivities.length === 0;
    rawCandidates.push({
      category: "ai_suggestion",
      priority: "low",
      dedupeKey: `evening_encouragement:${localDate}`,
      title:
        lang === "ar"
          ? `ما تستسلم${arName} — أنت قدها! 💚`
          : `Don't give up${enName} — you've got this! 💚`,
      body:
        lang === "ar"
          ? needsLightWalk
            ? `ممكن يصير معك يوم طويل أو غير مثالي${arName}، ولكن أنت قدها! لو تمشي شوي زيادة اليوم وترتاح منيح، بكرة بيمشي الحال وبنرجع أقوى 💪`
            : `يعطيك العافية على مجهودك اليوم${arName}! حتى لو اليوم ما كان مثالي بالكامل، الاستمرارية هي السر — أنت قدها وبكرة يوم جديد وأحلى 💪`
          : needsLightWalk
          ? `Not every day has to be perfect${enName}, and you've totally got this! A short light walk tonight if you can, good rest, and tomorrow we come back even stronger 💪`
          : `Proud of your effort today${enName}! Even if today wasn't perfect, consistency wins—you've got this and tomorrow is a fresh win 💪`,
      safePushBody:
        lang === "ar"
          ? `رسالة تشجيع مسائية من ميزانك${arName}: ما تستسلم، أنت قدها وبكرة أحلى 💚`
          : `Evening boost from Mizanak${enName}: keep going, you've got this 💚`,
      actionUrl: "/",
      reasonCode: "evening_encouragement",
      requiresAiEnhancement: false,
      factualContext: {
        localHour,
        todayMealsCount: ctx.todayMeals.length,
        needsLightWalk,
      },
    });
  }

  // Sort candidates by priority (critical > high > normal > low) and pick the FIRST that passes timing & anti-spam!
  const priorityOrder: Record<NotificationPriority, number> = {
    critical: 4,
    high: 3,
    normal: 2,
    low: 1,
  };
  rawCandidates.sort((a, b) => priorityOrder[b.priority] - priorityOrder[a.priority]);

  for (const candidate of rawCandidates) {
    const gate = evaluateTimingAndAntiSpam({
      category: candidate.category,
      dedupeKey: candidate.dedupeKey,
      priority: candidate.priority,
      preferences: ctx.preferences,
      recentNotifications7d: ctx.recentNotifications7d,
      timezone: ctx.timezone,
      now,
    });
    if (gate.allowed) {
      return {
        selected: candidate,
        suppressedReasons,
        weeklySummary,
      };
    }
    suppressedReasons.push(`${candidate.reasonCode}:${gate.reason}`);
  }

  return {
    selected: null,
    suppressedReasons,
    weeklySummary,
  };
}

export type ProactiveCheckInMode =
  | "morning_initiation"
  | "post_meal_followup"
  | "late_night_catchup"
  | "daytime_default";

export interface ProactiveCheckInState {
  mode: ProactiveCheckInMode;
  localHour: number;
  headlineAr: string;
  headlineEn: string;
  subtitleAr: string;
  subtitleEn: string;
  primaryAction: {
    labelAr: string;
    labelEn: string;
    promptAr: string;
    promptEn: string;
  };
  secondaryAction: {
    labelAr: string;
    labelEn: string;
    promptAr: string;
    promptEn: string;
  };
}

/**
 * Computes timezone-accurate proactive AI conversation check-ins when a user opens Mizanak:
 * 1) Morning Initiation (05:00-11:59, 0 meals): "صباح الخير، شو أكلت اليوم؟" + On-Demand Meal Planner
 * 2) Interval Post-Meal Follow-up (2-3.5h since last meal, daytime, kcal remaining): Hydration + Next Meal
 * 3) Late-Night Catch-up (21:00-04:59, 0 meals): Zero missed-morning spam — quick catch-up log OR tomorrow's plan
 * 4) Daytime Default: Personalized coach greeting + quick meal plan / logging actions
 */
export function getProactiveChatCheckIn(params: {
  userName?: string | null;
  timezone?: string | null;
  now?: Date;
  todayMealsCount: number;
  latestMealCreatedAt?: Date | string | null;
  remainingCalories: number;
}): ProactiveCheckInState {
  const now = params.now ?? new Date();
  const localHour = getLocalHour(params.timezone, now);
  const firstName = params.userName?.trim().split(/\s+/)[0] || "";
  const arName = firstName ? ` يا ${firstName}` : "";
  const enName = firstName ? `, ${firstName}` : "";
  const remCal = Math.max(0, Math.round(params.remainingCalories));

  // 1. Morning Initiation (05:00 .. 11:59 with no meals logged yet)
  if (localHour >= 5 && localHour < 12 && params.todayMealsCount === 0) {
    return {
      mode: "morning_initiation",
      localHour,
      headlineAr: `صباح الخير${arName}، شو أكلت اليوم؟`,
      headlineEn: `Good morning${enName}, what have you eaten today?`,
      subtitleAr:
        "ابدأ يومك صح—اكتب فطورك لأحسبلك السعرات والماكروز فوراً، أو اطلب خطة وجبات مخصّصة ليومك وأسبوعك حسب هدفك وميزانيتك.",
      subtitleEn:
        "Start your day strong—tell me your breakfast to log it instantly, or build a custom daily/weekly meal plan tailored to your goals and budget.",
      primaryAction: {
        labelAr: "ابني لي خطة وجبات اليوم / الأسبوع",
        labelEn: "Build my daily / weekly meal plan",
        promptAr: "بدي خطة وجبات مخصّصة ليومي وأسبوعي حسب هدفي وميزانيتي",
        promptEn: "Build me a personalized daily and weekly meal plan for my goal and budget",
      },
      secondaryAction: {
        labelAr: "شو أبلش آكل اليوم؟",
        labelEn: "What should I eat first today?",
        promptAr: "صباح الخير، شو أبلش آكل اليوم ضمن سعراتي وهدفي؟",
        promptEn: "Good morning, what should I eat first today within my calorie target?",
      },
    };
  }

  // 2. Late-Night Catch-up (21:00 .. 04:59 with 0 meals logged all day — ZERO missed-morning spam!)
  if ((localHour >= 21 || localHour < 5) && params.todayMealsCount === 0) {
    return {
      mode: "late_night_catchup",
      localHour,
      headlineAr: `مساء الخير${arName} — يومك كان مشغول اليوم؟`,
      headlineEn: `Good evening${enName} — busy day today?`,
      subtitleAr:
        "ولا يهمك! ما في داعي لأي تنبيهات متأخرة—تقدر تسجّل وجبات اليوم بسرعة برسالة واحدة، أو نجهّز سوا خطة بكرا من هلق.",
      subtitleEn:
        "No stress and no missed-alert spam—you can log today's meals quickly in one message, or let's plan tomorrow's meals right now.",
      primaryAction: {
        labelAr: "جهّز لي خطة وجبات بكرا",
        labelEn: "Plan tomorrow's meals",
        promptAr: "بدي نجهّز خطة وجبات بكرا حسب هدفي وميزانيتي",
        promptEn: "Let's build tomorrow's meal plan based on my goal and budget",
      },
      secondaryAction: {
        labelAr: "تسجيل سريع لوجبات اليوم",
        labelEn: "Quick catch-up log for today",
        promptAr: "بدي أسجّل وجباتي اللي أكلتها اليوم بسرعة برسالة واحدة",
        promptEn: "I want to quickly catch up and log all the meals I ate today",
      },
    };
  }

  // 3. Interval Post-Meal Follow-up (2 to 3.5 hours after latest meal during daytime, with calories left)
  if (
    params.todayMealsCount >= 1 &&
    params.latestMealCreatedAt &&
    localHour >= 9 &&
    localHour < 21 &&
    remCal > 150
  ) {
    const latestMs = new Date(params.latestMealCreatedAt).getTime();
    const hoursElapsed = Number.isFinite(latestMs)
      ? (now.getTime() - latestMs) / (1000 * 60 * 60)
      : -1;
    if (hoursElapsed >= 2.0 && hoursElapsed <= 3.5) {
      return {
        mode: "post_meal_followup",
        localHour,
        headlineAr: `كيف وضعك بعد آخر وجبة${arName}؟ 💧`,
        headlineEn: `How are you feeling since your last meal${enName}? 💧`,
        subtitleAr: `عدّت ساعتين وشوي على آخر وجبة—لا تنسَ شرب الماء! تبقّى لك ${remCal} سعرة اليوم، تحب تقترح عليك وجبتك الجاية؟`,
        subtitleEn: `It's been 2–3 hours since your last meal—stay hydrated! You have ${remCal} kcal left today—want a smart next-meal idea?`,
        primaryAction: {
          labelAr: "اقترح لي وجبتي الجاية ضمن سعراتي",
          labelEn: "Suggest my next meal within calories",
          promptAr: `تبقّى لي ${remCal} سعرة، شو أفضل وجبة جاية أقدر آكلها الآن؟`,
          promptEn: `I have ${remCal} kcal remaining—what's the best next meal I can eat right now?`,
        },
        secondaryAction: {
          labelAr: "ابني لي خطة باقي اليوم",
          labelEn: "Plan the rest of my day",
          promptAr: "اعمل لي خطة لباقي وجباتي اليوم حسب سعراتي وميزانيتي",
          promptEn: "Plan the rest of my meals today based on my remaining calories and budget",
        },
      };
    }
  }

  // 3b. Warm End-of-Day Encouragement (19:00 .. 04:59 when user already logged meals today)
  if ((localHour >= 19 || localHour < 5) && params.todayMealsCount >= 1) {
    const wentOver = params.remainingCalories < -80;
    return {
      mode: "late_night_catchup",
      localHour,
      headlineAr: wentOver
        ? `ما تستسلم${arName} — أنت قدها! 💪`
        : `يعطيك العافية على يومك${arName} 💚`,
      headlineEn: wentOver
        ? `Don't give up${enName} — you've got this! 💪`
        : `Great effort today${enName} 💚`,
      subtitleAr: wentOver
        ? "طبيعي جداً يصير يوم تتجاوز فيه السعرات شوي — امشي شوي زيادة اليوم (15–20 دقيقة خفيفة)، اشرب مي، وبكرة بيمشي الحال وبنرجع أقوى!"
        : `سجّلت ${params.todayMealsCount} وجبات اليوم وبقي لك ${remCal} سعرة. تحب نختم يومك بعشاء خفيف أو نجهّز سوا خطة بكرا؟`,
      subtitleEn: wentOver
        ? "Going a bit over happens to everyone—a light 15–20 min walk tonight, good hydration, and tomorrow is a fresh win!"
        : `You logged ${params.todayMealsCount} meals today with ${remCal} kcal left. Want a light evening option or tomorrow's plan?`,
      primaryAction: {
        labelAr: wentOver ? "كيف أوازن يومي وبكرا بذكاء؟" : "اقترح لي عشاء خفيف مناسب لي",
        labelEn: wentOver ? "How do I bounce back smartly?" : "Suggest a light dinner for me",
        promptAr: wentOver
          ? "اليوم تجاوزت سعراتي شوي، كيف أوازن الليلة وبكرا بدون حرمان؟"
          : `تبقّى لي ${remCal} سعرة، اقترح لي عشاء خفيف ومشبع مناسب لهدفي`,
        promptEn: wentOver
          ? "I went a bit over my calories today—how can I balance tonight and tomorrow without restriction?"
          : `I have ${remCal} kcal left—suggest a light, filling dinner for my goal`,
      },
      secondaryAction: {
        labelAr: "جهّز لي خطة وجبات بكرا",
        labelEn: "Plan tomorrow's meals",
        promptAr: "بدي نجهّز خطة وجبات بكرا حسب هدفي وميزانيتي",
        promptEn: "Let's build tomorrow's meal plan based on my goal and budget",
      },
    };
  }

  // 4. Default Daytime Welcome
  return {
    mode: "daytime_default",
    localHour,
    headlineAr: `أهلاً بك في ميزانك${arName}!`,
    headlineEn: `Welcome to Mizanak${enName}!`,
    subtitleAr:
      "أنا مساعدك الغذائي الذكي. اسألني عن أي طعام، سجّل وجباتك بسهولة، أو ابني خطة وجبات مخصّصة حسب هدفك وصحتك وميزانيتك.",
    subtitleEn:
      "I'm your intelligent nutrition coach. Ask about any food, log meals in one click, or build a custom plan tailored to your goal, health, and budget.",
    primaryAction: {
      labelAr: "ابني لي خطة وجبات مخصّصة",
      labelEn: "Build my custom meal plan",
      promptAr: "بدي خطة وجبات مخصّصة حسب هدفي وميزانيتي",
      promptEn: "Build me a personalized meal plan tailored to my goal and budget",
    },
    secondaryAction: {
      labelAr: "كيف أحسب احتياجي من البروتين والكارب؟",
      labelEn: "How are protein & carbs calculated?",
      promptAr: "كيف أحسب احتياجي اليومي من البروتين والكارب والدهون والسعرات حسب وزني وهدفي؟",
      promptEn: "How do I calculate my daily protein, carbs, fats, and calories for my weight and goal?",
    },
  };
}
