import { NextResponse } from "next/server";
import { z } from "zod";
import { db, sql as neonSql } from "@/db";
import { recordAppError } from "@/lib/monitoring/error-tracker";
import {
  dailyActivities,
  dailyActivitySummaries,
  userAchievements,
  userProfiles,
  meals,
} from "@/db/schema";
import { eq, and, gte, desc } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { sanitizeUntrustedData } from "@/lib/security/prompt-guard";
import { invalidateUserReadCaches } from "@/lib/cache/user-cache";
import {
  getDefaultActivityGoalsForSport,
  type ActivityGoalConfig,
} from "@/lib/nutrition/sports-engine";
import {
  ACTIVITY_CATEGORIES,
  ACHIEVEMENT_CATALOG,
  buildChallengesProgress,
  computeMonthlyCommitment,
  computeStreakStats,
  evaluateDailyFlameRings,
  evaluateEligibleAchievements,
  getLocalDateString,
  shiftDateString,
  type DailySummaryRecord,
} from "@/lib/activity/activity-engine";
import { evaluateAndDispatchForUser } from "@/lib/notifications/notification-store";

const NO_STORE = { "Cache-Control": "no-store, private" };
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const logActivitySchema = z.object({
  activityDate: z.string().regex(DATE_REGEX).optional(),
  category: z.enum(ACTIVITY_CATEGORIES),
  activityType: z.string().trim().min(1).max(100),
  durationMinutes: z.coerce.number().int().min(1).max(600).default(30),
  intensity: z.enum(["low", "moderate", "high"]).default("moderate"),
  isRecovery: z.boolean().default(false),
});

function resolveGoals(profile: { primarySport?: string | null; activityGoals?: unknown } | null): ActivityGoalConfig[] {
  if (profile && Array.isArray(profile.activityGoals) && profile.activityGoals.length === 4) {
    return profile.activityGoals as ActivityGoalConfig[];
  }
  return getDefaultActivityGoalsForSport(profile?.primarySport);
}

function mapSummaryRow(r: {
  activityDate: string;
  completedCategories: unknown;
  completedCount: number;
  totalGoals: number;
  completionPct: number;
  allGoalsCompleted: boolean;
  qualifiesForStreak: boolean;
  isRecoveryDay: boolean;
}): DailySummaryRecord {
  const cats = Array.isArray(r.completedCategories) ? (r.completedCategories as string[]) : [];
  return {
    activityDate: r.activityDate,
    completedCategories: cats,
    completedCount: r.completedCount,
    totalGoals: r.totalGoals,
    completionPct: r.completionPct,
    allGoalsCompleted: r.allGoalsCompleted,
    qualifiesForStreak: r.qualifiesForStreak,
    isRecoveryDay: r.isRecoveryDay,
  };
}

let activityTablesEnsured = false;

async function ensureActivityTablesSafe(): Promise<void> {
  if (activityTablesEnsured) return;
  try {
    await neonSql`
      CREATE TABLE IF NOT EXISTS mizan_daily_activities (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
        activity_date text NOT NULL,
        category text NOT NULL,
        activity_type text NOT NULL,
        duration_minutes integer NOT NULL DEFAULT 30,
        intensity text NOT NULL DEFAULT 'moderate',
        is_recovery boolean NOT NULL DEFAULT false,
        completed_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await neonSql`
      CREATE UNIQUE INDEX IF NOT EXISTS mizan_daily_act_user_date_cat_uq
        ON mizan_daily_activities (user_id, activity_date, category)
    `;
    await neonSql`
      CREATE TABLE IF NOT EXISTS mizan_daily_activity_summaries (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
        activity_date text NOT NULL,
        completed_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
        completed_count integer NOT NULL DEFAULT 0,
        total_goals integer NOT NULL DEFAULT 5,
        completion_pct integer NOT NULL DEFAULT 0,
        all_goals_completed boolean NOT NULL DEFAULT false,
        qualifies_for_streak boolean NOT NULL DEFAULT false,
        is_recovery_day boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await neonSql`
      CREATE UNIQUE INDEX IF NOT EXISTS mizan_act_sum_user_date_uq
        ON mizan_daily_activity_summaries (user_id, activity_date)
    `;
    await neonSql`
      CREATE TABLE IF NOT EXISTS mizan_user_achievements (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
        achievement_code text NOT NULL,
        title_en text NOT NULL,
        title_ar text NOT NULL,
        unlocked_at timestamptz NOT NULL DEFAULT now(),
        metadata jsonb
      )
    `;
    await neonSql`
      CREATE UNIQUE INDEX IF NOT EXISTS mizan_ach_user_code_uq
        ON mizan_user_achievements (user_id, achievement_code)
    `;
    activityTablesEnsured = true;
  } catch {
    // Non-fatal fallback if DB driver is mocked or DDL restricted
  }
}

async function buildActivityPayload(
  userId: string,
  requestedDate?: string | null,
  options?: { persistTodaySummary?: boolean }
) {
  await ensureActivityTablesSafe();

  let profile:
    | {
        dailyCalorieTarget: number;
        dailyProteinTarget: number;
        dailyCarbsTarget: number;
        dailyFatTarget: number;
        primarySport?: string | null;
        timezone?: string | null;
        activityGoals?: unknown;
      }
    | null = null;

  try {
    const [p] = await db
      .select({
        dailyCalorieTarget: userProfiles.dailyCalorieTarget,
        dailyProteinTarget: userProfiles.dailyProteinTarget,
        dailyCarbsTarget: userProfiles.dailyCarbsTarget,
        dailyFatTarget: userProfiles.dailyFatTarget,
        primarySport: userProfiles.primarySport,
        timezone: userProfiles.timezone,
        activityGoals: userProfiles.activityGoals,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    profile = p ?? null;
  } catch {
    try {
      const rows = (await neonSql`
        SELECT daily_calorie_target, daily_protein_target, daily_carbs_target, daily_fat_target
        FROM mizan_profiles
        WHERE user_id = ${userId}::uuid
        LIMIT 1
      `) as Record<string, unknown>[];
      if (rows[0]) {
        profile = {
          dailyCalorieTarget: Number(rows[0].daily_calorie_target ?? 2000),
          dailyProteinTarget: Number(rows[0].daily_protein_target ?? 130),
          dailyCarbsTarget: Number(rows[0].daily_carbs_target ?? 220),
          dailyFatTarget: Number(rows[0].daily_fat_target ?? 65),
          primarySport: "general_fitness",
          timezone: "Asia/Beirut",
          activityGoals: null,
        };
      }
    } catch {
      profile = null;
    }
  }

  const todayDate = requestedDate || getLocalDateString(profile?.timezone);
  const weekStartDate = shiftDateString(todayDate, -6);
  const monthStartDate = shiftDateString(todayDate, -29);
  const historyStartDate = shiftDateString(todayDate, -365);

  const [todayItems, summaryRows, recentActivities, recentMeals30d, unlockedRows] = await Promise.all([
    db
      .select({
        id: dailyActivities.id,
        activityDate: dailyActivities.activityDate,
        category: dailyActivities.category,
        activityType: dailyActivities.activityType,
        durationMinutes: dailyActivities.durationMinutes,
        intensity: dailyActivities.intensity,
        isRecovery: dailyActivities.isRecovery,
        completedAt: dailyActivities.completedAt,
      })
      .from(dailyActivities)
      .where(and(eq(dailyActivities.userId, userId), eq(dailyActivities.activityDate, todayDate)))
      .orderBy(desc(dailyActivities.completedAt))
      .catch(() => []),
    db
      .select({
        activityDate: dailyActivitySummaries.activityDate,
        completedCategories: dailyActivitySummaries.completedCategories,
        completedCount: dailyActivitySummaries.completedCount,
        totalGoals: dailyActivitySummaries.totalGoals,
        completionPct: dailyActivitySummaries.completionPct,
        allGoalsCompleted: dailyActivitySummaries.allGoalsCompleted,
        qualifiesForStreak: dailyActivitySummaries.qualifiesForStreak,
        isRecoveryDay: dailyActivitySummaries.isRecoveryDay,
      })
      .from(dailyActivitySummaries)
      .where(
        and(
          eq(dailyActivitySummaries.userId, userId),
          gte(dailyActivitySummaries.activityDate, historyStartDate)
        )
      )
      .catch(() => []),
    db
      .select({
        category: dailyActivities.category,
        activityDate: dailyActivities.activityDate,
      })
      .from(dailyActivities)
      .where(
        and(eq(dailyActivities.userId, userId), gte(dailyActivities.activityDate, weekStartDate))
      )
      .catch(() => []),
    db
      .select({
        loggedDate: meals.loggedDate,
        calories: meals.calories,
        protein: meals.protein,
        carbs: meals.carbs,
        fat: meals.fat,
      })
      .from(meals)
      .where(and(eq(meals.userId, userId), gte(meals.loggedDate, monthStartDate)))
      .catch(() => []),
    db
      .select({
        achievementCode: userAchievements.achievementCode,
        unlockedAt: userAchievements.unlockedAt,
      })
      .from(userAchievements)
      .where(eq(userAchievements.userId, userId))
      .catch(() => []),
  ]);

  const recentMeals = recentMeals30d.filter((m) => m.loggedDate >= weekStartDate);
  const todayMeals = recentMeals.filter((m) => m.loggedDate === todayDate);
  const todayCalories = todayMeals.reduce((sum, m) => sum + Math.round(m.calories), 0);
  const todayProtein = todayMeals.reduce((sum, m) => sum + Number(m.protein || 0), 0);
  const todayCarbs = todayMeals.reduce((sum, m) => sum + Number(m.carbs || 0), 0);
  const todayFat = todayMeals.reduce((sum, m) => sum + Number(m.fat || 0), 0);
  const weeklyMealLoggedDays = new Set(recentMeals.map((m) => m.loggedDate)).size;

  const targets = {
    calories: profile?.dailyCalorieTarget ?? 2000,
    protein: profile?.dailyProteinTarget ?? 130,
    carbs: profile?.dailyCarbsTarget ?? 220,
    fat: profile?.dailyFatTarget ?? 65,
  };

  // Compute 30-day macro adherence analytics for the /activity Monthly Analytics Studio
  const byDayTotals = new Map<string, { cal: number; p: number; c: number; f: number }>();
  for (const m of recentMeals30d) {
    const prev = byDayTotals.get(m.loggedDate) || { cal: 0, p: 0, c: 0, f: 0 };
    prev.cal += Number(m.calories || 0);
    prev.p += Number(m.protein || 0);
    prev.c += Number(m.carbs || 0);
    prev.f += Number(m.fat || 0);
    byDayTotals.set(m.loggedDate, prev);
  }
  const loggedDaysCount = Math.max(1, byDayTotals.size);
  let sumCalPct = 0;
  let sumPPct = 0;
  let sumCPct = 0;
  let sumFPct = 0;
  for (const d of byDayTotals.values()) {
    sumCalPct += Math.min(100, Math.round((d.cal / Math.max(1, targets.calories)) * 100));
    sumPPct += Math.min(100, Math.round((d.p / Math.max(1, targets.protein)) * 100));
    sumCPct += Math.min(100, Math.round((d.c / Math.max(1, targets.carbs)) * 100));
    sumFPct += Math.min(100, Math.round((d.f / Math.max(1, targets.fat)) * 100));
  }
  const monthlyNutrition = {
    loggedDays30d: byDayTotals.size,
    avgCaloriesPct: byDayTotals.size > 0 ? Math.round(sumCalPct / loggedDaysCount) : 0,
    avgProteinPct: byDayTotals.size > 0 ? Math.round(sumPPct / loggedDaysCount) : 0,
    avgCarbsPct: byDayTotals.size > 0 ? Math.round(sumCPct / loggedDaysCount) : 0,
    avgFatPct: byDayTotals.size > 0 ? Math.round(sumFPct / loggedDaysCount) : 0,
  };

  const flame = evaluateDailyFlameRings({
    completedWorkoutCategories: todayItems.map((i) => i.category),
    consumed: { calories: todayCalories, protein: todayProtein, carbs: todayCarbs, fat: todayFat },
    targets,
  });

  const todaySummary: DailySummaryRecord = {
    activityDate: todayDate,
    completedCategories: flame.completedRingIds,
    completedCount: flame.completedCount,
    totalGoals: flame.totalGoals,
    completionPct: flame.completionPct,
    allGoalsCompleted: flame.allGoalsCompleted,
    qualifiesForStreak: flame.allGoalsCompleted,
    isRecoveryDay: todayItems.length > 0 && todayItems.every((i) => i.isRecovery),
  };

  if (options?.persistTodaySummary) {
    await db
      .insert(dailyActivitySummaries)
      .values({
        userId,
        activityDate: todayDate,
        completedCategories: todaySummary.completedCategories,
        completedCount: todaySummary.completedCount,
        totalGoals: todaySummary.totalGoals,
        completionPct: todaySummary.completionPct,
        allGoalsCompleted: todaySummary.allGoalsCompleted,
        qualifiesForStreak: todaySummary.qualifiesForStreak,
        isRecoveryDay: todaySummary.isRecoveryDay,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [dailyActivitySummaries.userId, dailyActivitySummaries.activityDate],
        set: {
          completedCategories: todaySummary.completedCategories,
          completedCount: todaySummary.completedCount,
          totalGoals: todaySummary.totalGoals,
          completionPct: todaySummary.completionPct,
          allGoalsCompleted: todaySummary.allGoalsCompleted,
          qualifiesForStreak: todaySummary.qualifiesForStreak,
          isRecoveryDay: todaySummary.isRecoveryDay,
          updatedAt: new Date(),
        },
      })
      .catch(() => {});
  }

  const summaries = [
    ...summaryRows.map(mapSummaryRow).filter((s) => s.activityDate !== todayDate),
    todaySummary,
  ];
  const streak = computeStreakStats(summaries, todayDate, 30);
  const monthlyCommitment = computeMonthlyCommitment(summaries, todayDate);

  const weeklyTrainingSessions = recentActivities.filter(
    (a) => a.category === "sport_training" || a.category === "strength" || a.category === "cardio"
  ).length;
  const weeklySportSessions = recentActivities.filter(
    (a) => a.category === "sport_training"
  ).length;

  const challenges = buildChallengesProgress({
    primarySport: profile?.primarySport,
    todayCompletedCount: todaySummary.completedCount,
    todayHasSportTraining: todayItems.some((i) => i.category === "sport_training"),
    todayMealCount: todayMeals.length,
    todayCalories,
    todayProtein,
    calorieTarget: targets.calories,
    proteinTarget: targets.protein,
    weeklyTrainingSessions,
    weeklyFullActivityDays: streak.weeklyCompletedDays,
    weeklyMealLoggedDays,
    weeklySportSessions,
  });

  // Batch-insert any newly earned achievements idempotently (eliminates N+1 loop query)
  const eligible = evaluateEligibleAchievements({
    totalCompletedDays: streak.totalCompletedDays,
    longestStreak: streak.longestStreak,
    weeklyMealLoggedDays,
  });
  const unlockedMap = new Map(unlockedRows.map((u) => [u.achievementCode, u.unlockedAt]));
  const newlyUnlocked: string[] = [];

  const toInsert = eligible
    .filter((def) => !unlockedMap.has(def.code))
    .map((def) => ({
      userId,
      achievementCode: def.code,
      titleEn: def.titleEn,
      titleAr: def.titleAr,
      metadata: {
        descriptionEn: def.descriptionEn,
        descriptionAr: def.descriptionAr,
      },
    }));

  if (toInsert.length > 0) {
    const inserted = await db
      .insert(userAchievements)
      .values(toInsert)
      .onConflictDoNothing()
      .returning({
        achievementCode: userAchievements.achievementCode,
        unlockedAt: userAchievements.unlockedAt,
      })
      .catch(() => []);
    for (const row of inserted) {
      unlockedMap.set(row.achievementCode, row.unlockedAt);
      newlyUnlocked.push(row.achievementCode);
    }
  }

  const achievements = ACHIEVEMENT_CATALOG.map((def) => ({
    ...def,
    unlocked: unlockedMap.has(def.code),
    unlockedAt: unlockedMap.get(def.code) ?? null,
  }));

  return {
    date: todayDate,
    timezone: profile?.timezone || "Asia/Beirut",
    primarySport: profile?.primarySport || "general_fitness",
    goals: resolveGoals(profile),
    flame,
    todaySummary,
    todayItems,
    streak,
    monthlyCommitment,
    monthlyNutrition,
    challenges,
    achievements,
    newlyUnlocked,
  };
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const url = new URL(req.url);
  const rawDate = url.searchParams.get("date");
  if (rawDate && !DATE_REGEX.test(rawDate)) {
    return NextResponse.json(
      { error: "Invalid date format (expected YYYY-MM-DD)." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const data = await buildActivityPayload(user.id, rawDate);
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (err) {
    await recordAppError({
      route: "GET /api/activities",
      errorCode: "ACTIVITIES_LOAD_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(
      { error: "Failed to load daily activities." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`activities:post:u:${user.id}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many activity updates. Please slow down." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = logActivitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid activity data." }, { status: 400, headers: NO_STORE });
  }

  try {
    await ensureActivityTablesSafe();
    const [profile] = await db
      .select({ timezone: userProfiles.timezone })
      .from(userProfiles)
      .where(eq(userProfiles.userId, user.id))
      .limit(1)
      .catch(() => []);

    const localToday = getLocalDateString(profile?.timezone);
    const activityDate = parsed.data.activityDate || localToday;
    const maxAllowedDate = shiftDateString(localToday, 1);
    if (activityDate > maxAllowedDate) {
      return NextResponse.json(
        { error: "Cannot log activities for future dates." },
        { status: 400, headers: NO_STORE }
      );
    }

    const cleanType = sanitizeUntrustedData(parsed.data.activityType, 100) || parsed.data.category;

    // Atomic upsert on (user_id, activity_date, category) prevents duplicate submissions
    const [savedActivity] = await db
      .insert(dailyActivities)
      .values({
        userId: user.id,
        activityDate,
        category: parsed.data.category,
        activityType: cleanType,
        durationMinutes: parsed.data.durationMinutes,
        intensity: parsed.data.intensity,
        isRecovery: parsed.data.isRecovery,
        completedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          dailyActivities.userId,
          dailyActivities.activityDate,
          dailyActivities.category,
        ],
        set: {
          activityType: cleanType,
          durationMinutes: parsed.data.durationMinutes,
          intensity: parsed.data.intensity,
          isRecovery: parsed.data.isRecovery,
          completedAt: new Date(),
        },
      })
      .returning();

    invalidateUserReadCaches(user.id);
    // Non-blocking workout completion celebration / suppression check
    void evaluateAndDispatchForUser(user.id, { allowAiCopy: false }).catch(() => {});

    const payload = await buildActivityPayload(user.id, activityDate, { persistTodaySummary: true });
    return NextResponse.json({ activity: savedActivity, ...payload }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to save activity." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`activities:del:u:${user.id}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const url = new URL(req.url);
  const rawDate = url.searchParams.get("date");
  const rawCategory = url.searchParams.get("category");

  if (!rawDate || !DATE_REGEX.test(rawDate)) {
    return NextResponse.json({ error: "Valid date (YYYY-MM-DD) is required." }, { status: 400, headers: NO_STORE });
  }
  if (!rawCategory || !(ACTIVITY_CATEGORIES as readonly string[]).includes(rawCategory)) {
    return NextResponse.json({ error: "Valid activity category is required." }, { status: 400, headers: NO_STORE });
  }

  try {
    await db
      .delete(dailyActivities)
      .where(
        and(
          eq(dailyActivities.userId, user.id),
          eq(dailyActivities.activityDate, rawDate),
          eq(dailyActivities.category, rawCategory)
        )
      );

    invalidateUserReadCaches(user.id);

    const payload = await buildActivityPayload(user.id, rawDate, { persistTodaySummary: true });
    return NextResponse.json({ ok: true, ...payload }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to undo activity." },
      { status: 500, headers: NO_STORE }
    );
  }
}
