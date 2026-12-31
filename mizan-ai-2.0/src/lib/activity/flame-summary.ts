import { db } from "@/db";
import {
  dailyActivities,
  dailyActivitySummaries,
  meals,
  userProfiles,
} from "@/db/schema";
import { and, eq } from "drizzle-orm";
import {
  evaluateDailyFlameRings,
  type DailyFlameProgress,
  type DailySummaryRecord,
} from "./activity-engine";

/**
 * Recomputes and persists the user's 4-ring daily flame summary for a specific date:
 * 1) Any 1 of the 4 physical activities completed
 * 2) Daily protein target reached
 * 3) Daily carbs target reached
 * 4) Daily fat target reached
 *
 * Called automatically whenever activities, meals, or profile targets change.
 */
export async function recomputeDailyFlameSummary(
  userId: string,
  activityDate: string
): Promise<{ summary: DailySummaryRecord; flame: DailyFlameProgress } | null> {
  const [profileRows, activityRows, mealRows] = await Promise.all([
    db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1),
    db
      .select()
      .from(dailyActivities)
      .where(
        and(
          eq(dailyActivities.userId, userId),
          eq(dailyActivities.activityDate, activityDate)
        )
      ),
    db
      .select()
      .from(meals)
      .where(and(eq(meals.userId, userId), eq(meals.loggedDate, activityDate))),
  ]);

  const profile = profileRows[0];
  const targets = {
    calories: profile?.dailyCalorieTarget ?? 2000,
    protein: profile?.dailyProteinTarget ?? 130,
    carbs: profile?.dailyCarbsTarget ?? 220,
    fat: profile?.dailyFatTarget ?? 65,
  };

  const consumed = mealRows.reduce(
    (acc, m) => ({
      calories: acc.calories + Math.round(Number(m.calories || 0)),
      protein: acc.protein + Number(m.protein || 0),
      carbs: acc.carbs + Number(m.carbs || 0),
      fat: acc.fat + Number(m.fat || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const flame = evaluateDailyFlameRings({
    completedWorkoutCategories: activityRows.map((a) => a.category),
    consumed,
    targets,
  });

  const isRecoveryDay =
    activityRows.length > 0 && activityRows.every((r) => r.isRecovery);

  const [saved] = await db
    .insert(dailyActivitySummaries)
    .values({
      userId,
      activityDate,
      completedCategories: flame.completedRingIds,
      completedCount: flame.completedCount,
      totalGoals: flame.totalGoals,
      completionPct: flame.completionPct,
      allGoalsCompleted: flame.allGoalsCompleted,
      qualifiesForStreak: flame.allGoalsCompleted,
      isRecoveryDay,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [dailyActivitySummaries.userId, dailyActivitySummaries.activityDate],
      set: {
        completedCategories: flame.completedRingIds,
        completedCount: flame.completedCount,
        totalGoals: flame.totalGoals,
        completionPct: flame.completionPct,
        allGoalsCompleted: flame.allGoalsCompleted,
        qualifiesForStreak: flame.allGoalsCompleted,
        isRecoveryDay,
        updatedAt: new Date(),
      },
    })
    .returning();

  const summary: DailySummaryRecord = {
    activityDate: saved.activityDate,
    completedCategories: Array.isArray(saved.completedCategories)
      ? (saved.completedCategories as string[])
      : flame.completedRingIds,
    completedCount: saved.completedCount,
    totalGoals: saved.totalGoals,
    completionPct: saved.completionPct,
    allGoalsCompleted: saved.allGoalsCompleted,
    qualifiesForStreak: saved.qualifiesForStreak,
    isRecoveryDay: saved.isRecoveryDay,
  };

  return { summary, flame };
}

/**
 * Best-effort wrapper used inside meal/profile routes so summary updates never
 * break core meal persistence or mocked unit tests.
 */
export async function syncDailyFlameSummarySafe(
  userId: string,
  activityDate: string
): Promise<void> {
  try {
    await recomputeDailyFlameSummary(userId, activityDate);
  } catch {
    // non-fatal side effect (e.g., partial DB mocks in unit tests)
  }
}
