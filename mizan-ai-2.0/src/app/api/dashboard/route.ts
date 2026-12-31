import { NextResponse } from "next/server";
import { db, sql as neonSql } from "@/db";
import { dailyActivities, dailyActivitySummaries, meals, userProfiles } from "@/db/schema";
import { eq, and, desc, gte } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { getOrLoadUserCache } from "@/lib/cache/user-cache";
import { getDefaultActivityGoalsForSport, type ActivityGoalConfig } from "@/lib/nutrition/sports-engine";
import { recordAppError } from "@/lib/monitoring/error-tracker";
import {
  computeStreakStats,
  evaluateDailyFlameRings,
  getLocalDateString,
  shiftDateString,
  type DailySummaryRecord,
} from "@/lib/activity/activity-engine";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET(req: Request) {
  const user = await getCurrentUser();
  const url = new URL(req.url);
  const rawDate = url.searchParams.get("date");
  if (rawDate && !DATE_REGEX.test(rawDate)) {
    return NextResponse.json(
      { error: "Invalid date format (expected YYYY-MM-DD)." },
      { status: 400, headers: NO_STORE }
    );
  }

  if (!user) {
    const guestDate = rawDate || new Date().toISOString().slice(0, 10);
    return NextResponse.json(
      {
        authenticated: false,
        date: guestDate,
        targets: { calories: 2000, protein: 130, carbs: 220, fat: 65 },
        consumed: { calories: 0, protein: 0, carbs: 0, fat: 0 },
        remaining: { calories: 2000, protein: 130, carbs: 220, fat: 65 },
        overTarget: { calories: 0, protein: 0, carbs: 0, fat: 0 },
        meals: [],
        profileMeta: null,
        activity: null,
      },
      { headers: NO_STORE }
    );
  }

  try {
    const cacheKey = `dashboard:${rawDate || "local_today"}`;
    const payload = await getOrLoadUserCache(user.id, cacheKey, 10_000, async () => {
      let profile:
        | {
            dailyCalorieTarget: number;
            dailyProteinTarget: number;
            dailyCarbsTarget: number;
            dailyFatTarget: number;
            onboardingCompleted: boolean;
            primarySport?: string | null;
            goal?: string | null;
            timezone?: string | null;
            weightKg?: number | null;
            activityGoals?: unknown;
          }
        | undefined;

      try {
        const [p] = await db
          .select()
          .from(userProfiles)
          .where(eq(userProfiles.userId, user.id))
          .limit(1);
        profile = p;
      } catch (profileErr) {
        await recordAppError({
          route: "GET /api/dashboard",
          errorCode: "DASHBOARD_PROFILE_FALLBACK",
          message: profileErr instanceof Error ? profileErr.message : String(profileErr),
          statusCode: 500,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          userAgent: req.headers.get("user-agent"),
        });
        const rows = (await neonSql`
          SELECT daily_calorie_target, daily_protein_target, daily_carbs_target,
                 daily_fat_target, onboarding_completed, goal, weight_kg
          FROM mizan_profiles
          WHERE user_id = ${user.id}::uuid
          LIMIT 1
        `) as Record<string, unknown>[];
        if (rows[0]) {
          profile = {
            dailyCalorieTarget: Number(rows[0].daily_calorie_target ?? 2000),
            dailyProteinTarget: Number(rows[0].daily_protein_target ?? 130),
            dailyCarbsTarget: Number(rows[0].daily_carbs_target ?? 220),
            dailyFatTarget: Number(rows[0].daily_fat_target ?? 65),
            onboardingCompleted: Boolean(rows[0].onboarding_completed),
            goal: rows[0].goal ? String(rows[0].goal) : "maintain",
            primarySport: "general_fitness",
            timezone: "Asia/Beirut",
            weightKg: rows[0].weight_kg !== null && rows[0].weight_kg !== undefined ? Number(rows[0].weight_kg) : null,
            activityGoals: null,
          };
        }
      }

      const effectiveDate = rawDate || getLocalDateString(profile?.timezone);
      const historyStart = shiftDateString(effectiveDate, -120);

      const [todayMeals, todayActivities, summaryRows] = await Promise.all([
        db
          .select()
          .from(meals)
          .where(and(eq(meals.userId, user.id), eq(meals.loggedDate, effectiveDate)))
          .orderBy(desc(meals.createdAt)),
        db
          .select()
          .from(dailyActivities)
          .where(
            and(
              eq(dailyActivities.userId, user.id),
              eq(dailyActivities.activityDate, effectiveDate)
            )
          )
          .catch(async (actErr) => {
            await recordAppError({
              route: "GET /api/dashboard",
              errorCode: "DASHBOARD_ACTIVITY_FALLBACK",
              message: actErr instanceof Error ? actErr.message : String(actErr),
              statusCode: 500,
              userId: user.id,
              userEmail: user.email,
              userName: user.name,
              userAgent: req.headers.get("user-agent"),
            });
            return [];
          }),
        db
          .select()
          .from(dailyActivitySummaries)
          .where(
            and(
              eq(dailyActivitySummaries.userId, user.id),
              gte(dailyActivitySummaries.activityDate, historyStart)
            )
          )
          .catch(async (sumErr) => {
            await recordAppError({
              route: "GET /api/dashboard",
              errorCode: "DASHBOARD_SUMMARY_FALLBACK",
              message: sumErr instanceof Error ? sumErr.message : String(sumErr),
              statusCode: 500,
              userId: user.id,
              userEmail: user.email,
              userName: user.name,
              userAgent: req.headers.get("user-agent"),
            });
            return [];
          }),
      ]);

      const targets = {
        calories: profile?.dailyCalorieTarget ?? 2000,
        protein: profile?.dailyProteinTarget ?? 130,
        carbs: profile?.dailyCarbsTarget ?? 220,
        fat: profile?.dailyFatTarget ?? 65,
      };

      const consumed = todayMeals.reduce(
        (acc, m) => ({
          calories: acc.calories + Math.round(m.calories),
          protein: Math.round((acc.protein + m.protein) * 10) / 10,
          carbs: Math.round((acc.carbs + m.carbs) * 10) / 10,
          fat: Math.round((acc.fat + m.fat) * 10) / 10,
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      );

      const round1 = (v: number) => Math.round(v * 10) / 10;
      const remaining = {
        calories: Math.max(0, targets.calories - consumed.calories),
        protein: Math.max(0, round1(targets.protein - consumed.protein)),
        carbs: Math.max(0, round1(targets.carbs - consumed.carbs)),
        fat: Math.max(0, round1(targets.fat - consumed.fat)),
      };
      const overTarget = {
        calories: Math.max(0, consumed.calories - targets.calories),
        protein: Math.max(0, round1(consumed.protein - targets.protein)),
        carbs: Math.max(0, round1(consumed.carbs - targets.carbs)),
        fat: Math.max(0, round1(consumed.fat - targets.fat)),
      };

      const flame = evaluateDailyFlameRings({
        completedWorkoutCategories: todayActivities.map((a) => a.category),
        consumed,
        targets,
      });

      const liveTodaySummary: DailySummaryRecord = {
        activityDate: effectiveDate,
        completedCategories: flame.completedRingIds,
        completedCount: flame.completedCount,
        totalGoals: flame.totalGoals,
        completionPct: flame.completionPct,
        allGoalsCompleted: flame.allGoalsCompleted,
        qualifiesForStreak: flame.allGoalsCompleted,
        isRecoveryDay:
          todayActivities.length > 0 && todayActivities.every((a) => a.isRecovery),
      };

      const summaries: DailySummaryRecord[] = [
        ...summaryRows
          .filter((r) => r.activityDate !== effectiveDate)
          .map((r) => ({
            activityDate: r.activityDate,
            completedCategories: Array.isArray(r.completedCategories)
              ? (r.completedCategories as string[])
              : [],
            completedCount: r.completedCount,
            totalGoals: r.totalGoals,
            completionPct: r.completionPct,
            allGoalsCompleted: r.allGoalsCompleted,
            qualifiesForStreak: r.qualifiesForStreak,
            isRecoveryDay: r.isRecoveryDay,
          })),
        liveTodaySummary,
      ];
      const streak = computeStreakStats(summaries, effectiveDate, 30);

      const goals: ActivityGoalConfig[] =
        profile && Array.isArray(profile.activityGoals) && profile.activityGoals.length === 4
          ? (profile.activityGoals as ActivityGoalConfig[])
          : getDefaultActivityGoalsForSport(profile?.primarySport);

      return {
        authenticated: true,
        date: effectiveDate,
        targets,
        consumed,
        remaining,
        overTarget,
        meals: todayMeals,
        profileMeta: {
          onboardingCompleted: Boolean(profile?.onboardingCompleted),
          primarySport: profile?.primarySport || "general_fitness",
          goal: profile?.goal || "maintain",
          timezone: profile?.timezone || "Asia/Beirut",
          weightKg: profile?.weightKg ?? null,
        },
        activity: {
          date: effectiveDate,
          completedCount: flame.completedCount,
          totalGoals: flame.totalGoals,
          completionPct: flame.completionPct,
          allGoalsCompleted: flame.allGoalsCompleted,
          currentStreak: streak.currentStreak,
          longestStreak: streak.longestStreak,
          completedCategories: flame.completedRingIds,
          completedWorkoutCategories: flame.completedWorkoutCategories,
          rings: flame.rings,
          motivationEn: flame.motivationEn,
          motivationAr: flame.motivationAr,
          goals,
          items: todayActivities,
        },
      };
    });

    return NextResponse.json(payload, { headers: NO_STORE });
  } catch (err) {
    await recordAppError({
      route: "GET /api/dashboard",
      errorCode: "DASHBOARD_LOAD_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(
      { error: "Failed to load dashboard." },
      { status: 500, headers: NO_STORE }
    );
  }
}
