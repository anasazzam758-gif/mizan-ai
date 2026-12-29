import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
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

function mapSummaryRow(r: typeof dailyActivitySummaries.$inferSelect): DailySummaryRecord {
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

async function buildActivityPayload(
  userId: string,
  requestedDate?: string | null,
  options?: { persistTodaySummary?: boolean }
) {
  const [profileRows] = await Promise.all([
    db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1),
  ]);
  const profile = profileRows[0] ?? null;
  const todayDate = requestedDate || getLocalDateString(profile?.timezone);
  const weekStartDate = shiftDateString(todayDate, -6);
  const historyStartDate = shiftDateString(todayDate, -365);

  const [todayItems, summaryRows, recentActivities, recentMeals, unlockedRows] = await Promise.all([
    db
      .select()
      .from(dailyActivities)
      .where(and(eq(dailyActivities.userId, userId), eq(dailyActivities.activityDate, todayDate)))
      .orderBy(desc(dailyActivities.completedAt)),
    db
      .select()
      .from(dailyActivitySummaries)
      .where(
        and(
          eq(dailyActivitySummaries.userId, userId),
          gte(dailyActivitySummaries.activityDate, historyStartDate)
        )
      ),
    db
      .select()
      .from(dailyActivities)
      .where(
        and(eq(dailyActivities.userId, userId), gte(dailyActivities.activityDate, weekStartDate))
      ),
    db
      .select()
      .from(meals)
      .where(and(eq(meals.userId, userId), gte(meals.loggedDate, weekStartDate))),
    db.select().from(userAchievements).where(eq(userAchievements.userId, userId)),
  ]);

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

  const flame = evaluateDailyFlameRings({
    completedWorkoutCategories: todayItems.map((i) => i.category),
    consumed: { protein: todayProtein, carbs: todayCarbs, fat: todayFat },
    targets,
  });

  const todaySummary: DailySummaryRecord = {
    activityDate: todayDate,
    completedCategories: flame.completedRingIds,
    completedCount: flame.completedCount,
    totalGoals: 4,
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
      });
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

  // Sync any newly earned achievements idempotently (no duplicates)
  const eligible = evaluateEligibleAchievements({
    totalCompletedDays: streak.totalCompletedDays,
    longestStreak: streak.longestStreak,
    weeklyMealLoggedDays,
  });
  const unlockedMap = new Map(unlockedRows.map((u) => [u.achievementCode, u.unlockedAt]));
  const newlyUnlocked: string[] = [];

  for (const def of eligible) {
    if (!unlockedMap.has(def.code)) {
      const inserted = await db
        .insert(userAchievements)
        .values({
          userId,
          achievementCode: def.code,
          titleEn: def.titleEn,
          titleAr: def.titleAr,
          metadata: {
            descriptionEn: def.descriptionEn,
            descriptionAr: def.descriptionAr,
          },
        })
        .onConflictDoNothing()
        .returning();
      if (inserted[0]) {
        unlockedMap.set(def.code, inserted[0].unlockedAt);
        newlyUnlocked.push(def.code);
      }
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
  } catch {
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
