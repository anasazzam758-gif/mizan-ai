import { NextResponse } from "next/server";
import { z } from "zod";
import { db, sql as neonSql } from "@/db";
import { userProfiles, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  getCurrentUser,
  destroySession,
  invalidateAllUserSessions,
} from "@/lib/auth/session";
import { calculateDailyTargets } from "@/lib/nutrition/calculator";
import { SPORT_IDS, type ActivityGoalConfig } from "@/lib/nutrition/sports-engine";
import { ACTIVITY_CATEGORIES, getLocalDateString } from "@/lib/activity/activity-engine";
import { syncDailyFlameSummarySafe } from "@/lib/activity/flame-summary";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { sanitizeUntrustedData } from "@/lib/security/prompt-guard";
import { getOrLoadUserCache, invalidateUserReadCaches } from "@/lib/cache/user-cache";
import { recordAppError } from "@/lib/monitoring/error-tracker";

const NO_STORE = { "Cache-Control": "no-store, private" };

const activityGoalSchema = z.object({
  category: z.enum(ACTIVITY_CATEGORIES),
  labelEn: z.string().trim().min(1).max(80),
  labelAr: z.string().trim().min(1).max(80),
  targetMinutes: z.number().int().min(5).max(240),
});

const profileSchema = z.object({
  age: z.number().int().min(12).max(100),
  sex: z.enum(["male", "female", "other"]),
  heightCm: z.number().finite().min(100).max(250),
  weightKg: z.number().finite().min(30).max(300),
  targetWeightKg: z.number().finite().min(30).max(300).optional().nullable(),
  goal: z.enum(["weight_loss", "maintain", "muscle_gain", "healthy_eating", "performance"]),
  activityLevel: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
  primarySport: z.enum(SPORT_IDS).optional().default("general_fitness"),
  secondarySports: z.array(z.enum(SPORT_IDS)).max(5).optional().default([]),
  trainingIntensity: z.enum(["low", "moderate", "high"]).optional().default("moderate"),
  timezone: z.string().trim().min(2).max(64).optional().default("Asia/Beirut"),
  activityGoals: z.array(activityGoalSchema).length(4).optional().nullable(),
  exerciseFrequency: z.number().int().min(0).max(14).optional().nullable(),
  exerciseType: z.string().max(100).optional().nullable(),
  sleepHours: z.number().finite().min(2).max(16).optional().nullable(),
  dietaryPreferences: z.string().max(300).optional().nullable(),
  customCalorieTarget: z.number().int().min(1200).max(5500).optional().nullable(),
});

function extractPgCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  if (typeof e.code === "string") return e.code;
  if (e.cause && typeof e.cause.code === "string") return e.cause.code;
  return null;
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", errorCode: "UNAUTHORIZED" }, { status: 401, headers: NO_STORE });

  try {
    const profile = await getOrLoadUserCache(user.id, "profile", 10_000, async () => {
      try {
        const [p] = await db
          .select()
          .from(userProfiles)
          .where(eq(userProfiles.userId, user.id))
          .limit(1);
        return p ?? null;
      } catch (err) {
        if (extractPgCode(err) !== "42703") throw err;
        await recordAppError({
          route: "GET /api/profile",
          errorCode: "PROFILE_SCHEMA_FALLBACK",
          message: err instanceof Error ? err.message : String(err),
          statusCode: 500,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          userAgent: req.headers.get("user-agent"),
        });
        const rows = (await neonSql`
          SELECT user_id, age, sex, height_cm, weight_kg, goal, activity_level,
                 exercise_frequency, exercise_type, sleep_hours, dietary_preferences,
                 daily_calorie_target, daily_protein_target, daily_carbs_target,
                 daily_fat_target, onboarding_completed, updated_at
          FROM mizan_profiles
          WHERE user_id = ${user.id}::uuid
          LIMIT 1
        `) as Record<string, unknown>[];
        const r = rows[0];
        if (!r) return null;
        return {
          userId: String(r.user_id),
          age: r.age !== null ? Number(r.age) : null,
          sex: r.sex ? String(r.sex) : null,
          heightCm: r.height_cm !== null ? Number(r.height_cm) : null,
          weightKg: r.weight_kg !== null ? Number(r.weight_kg) : null,
          targetWeightKg: null,
          goal: r.goal ? String(r.goal) : "maintain",
          activityLevel: r.activity_level ? String(r.activity_level) : "moderate",
          primarySport: "general_fitness",
          secondarySports: [],
          trainingIntensity: "moderate",
          timezone: "Asia/Beirut",
          activityGoals: null,
          exerciseFrequency: r.exercise_frequency !== null ? Number(r.exercise_frequency) : null,
          exerciseType: r.exercise_type ? String(r.exercise_type) : null,
          sleepHours: r.sleep_hours !== null ? Number(r.sleep_hours) : null,
          dietaryPreferences: r.dietary_preferences ? String(r.dietary_preferences) : null,
          dailyCalorieTarget: Number(r.daily_calorie_target ?? 2000),
          dailyProteinTarget: Number(r.daily_protein_target ?? 130),
          dailyCarbsTarget: Number(r.daily_carbs_target ?? 220),
          dailyFatTarget: Number(r.daily_fat_target ?? 65),
          onboardingCompleted: Boolean(r.onboarding_completed),
          updatedAt: r.updated_at instanceof Date ? r.updated_at : new Date(),
        };
      }
    });

    return NextResponse.json({ user, profile }, { headers: NO_STORE });
  } catch (err) {
    await recordAppError({
      route: "GET /api/profile",
      errorCode: "PROFILE_LOAD_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(
      { error: "Failed to load profile.", errorCode: "PROFILE_LOAD_FAILED" },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function PUT(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });

  const rl = await checkRateLimitDistributed(`profile:put:u:${user.id}`, 20, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many profile update requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile values.", errorCode: "INVALID_PROFILE_VALUES" },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const d = parsed.data;
    const targets = calculateDailyTargets({
      age: d.age,
      sex: d.sex,
      heightCm: d.heightCm,
      weightKg: d.weightKg,
      activityLevel: d.activityLevel,
      goal: d.goal,
      primarySport: d.primarySport,
      trainingIntensity: d.trainingIntensity,
      exerciseFrequency: d.exerciseFrequency,
      customCalorieTarget: d.customCalorieTarget,
    });

    const finalCalories = targets.dailyCalorieTarget;
    const cleanExerciseType = d.exerciseType ? sanitizeUntrustedData(d.exerciseType, 100) : null;
    const cleanDietPrefs = d.dietaryPreferences
      ? sanitizeUntrustedData(d.dietaryPreferences, 300)
      : null;
    const cleanSecondarySports = Array.from(
      new Set((d.secondarySports || []).filter((s) => s !== d.primarySport))
    ).slice(0, 5);
    const cleanActivityGoals: ActivityGoalConfig[] | null = d.activityGoals
      ? d.activityGoals.map((g) => ({
          category: g.category,
          labelEn: sanitizeUntrustedData(g.labelEn, 80) || g.category,
          labelAr: sanitizeUntrustedData(g.labelAr, 80) || g.category,
          targetMinutes: g.targetMinutes,
        }))
      : null;

    let saved: Record<string, unknown> | undefined;
    try {
      const [row] = await db
        .insert(userProfiles)
        .values({
          userId: user.id,
          age: d.age,
          sex: d.sex,
          heightCm: d.heightCm,
          weightKg: d.weightKg,
          targetWeightKg: d.targetWeightKg ?? null,
          goal: d.goal,
          activityLevel: d.activityLevel,
          primarySport: d.primarySport,
          secondarySports: cleanSecondarySports,
          trainingIntensity: d.trainingIntensity,
          timezone: d.timezone,
          activityGoals: cleanActivityGoals,
          exerciseFrequency: d.exerciseFrequency ?? null,
          exerciseType: cleanExerciseType,
          sleepHours: d.sleepHours ?? null,
          dietaryPreferences: cleanDietPrefs,
          dailyCalorieTarget: finalCalories,
          dailyProteinTarget: targets.dailyProteinTarget,
          dailyCarbsTarget: targets.dailyCarbsTarget,
          dailyFatTarget: targets.dailyFatTarget,
          onboardingCompleted: true,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userProfiles.userId,
          set: {
            age: d.age,
            sex: d.sex,
            heightCm: d.heightCm,
            weightKg: d.weightKg,
            targetWeightKg: d.targetWeightKg ?? null,
            goal: d.goal,
            activityLevel: d.activityLevel,
            primarySport: d.primarySport,
            secondarySports: cleanSecondarySports,
            trainingIntensity: d.trainingIntensity,
            timezone: d.timezone,
            ...(d.activityGoals !== undefined ? { activityGoals: cleanActivityGoals } : {}),
            exerciseFrequency: d.exerciseFrequency ?? null,
            exerciseType: cleanExerciseType,
            sleepHours: d.sleepHours ?? null,
            dietaryPreferences: cleanDietPrefs,
            dailyCalorieTarget: finalCalories,
            dailyProteinTarget: targets.dailyProteinTarget,
            dailyCarbsTarget: targets.dailyCarbsTarget,
            dailyFatTarget: targets.dailyFatTarget,
            onboardingCompleted: true,
            updatedAt: new Date(),
          },
        })
        .returning();
      saved = row as unknown as Record<string, unknown>;
    } catch (upsertErr) {
      if (extractPgCode(upsertErr) !== "42703") throw upsertErr;
      await recordAppError({
        route: "PUT /api/profile",
        errorCode: "PROFILE_SCHEMA_FALLBACK",
        message: upsertErr instanceof Error ? upsertErr.message : String(upsertErr),
        statusCode: 500,
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        userAgent: req.headers.get("user-agent"),
      });
      await neonSql`
        INSERT INTO mizan_profiles (
          user_id, age, sex, height_cm, weight_kg, goal, activity_level,
          exercise_frequency, exercise_type, sleep_hours, dietary_preferences,
          daily_calorie_target, daily_protein_target, daily_carbs_target,
          daily_fat_target, onboarding_completed, updated_at
        ) VALUES (
          ${user.id}::uuid, ${d.age}, ${d.sex}, ${d.heightCm}, ${d.weightKg},
          ${d.goal}, ${d.activityLevel}, ${d.exerciseFrequency ?? null},
          ${cleanExerciseType}, ${d.sleepHours ?? null}, ${cleanDietPrefs},
          ${finalCalories}, ${targets.dailyProteinTarget}, ${targets.dailyCarbsTarget},
          ${targets.dailyFatTarget}, true, now()
        )
        ON CONFLICT (user_id) DO UPDATE SET
          age = EXCLUDED.age,
          sex = EXCLUDED.sex,
          height_cm = EXCLUDED.height_cm,
          weight_kg = EXCLUDED.weight_kg,
          goal = EXCLUDED.goal,
          activity_level = EXCLUDED.activity_level,
          exercise_frequency = EXCLUDED.exercise_frequency,
          exercise_type = EXCLUDED.exercise_type,
          sleep_hours = EXCLUDED.sleep_hours,
          dietary_preferences = EXCLUDED.dietary_preferences,
          daily_calorie_target = EXCLUDED.daily_calorie_target,
          daily_protein_target = EXCLUDED.daily_protein_target,
          daily_carbs_target = EXCLUDED.daily_carbs_target,
          daily_fat_target = EXCLUDED.daily_fat_target,
          onboarding_completed = true,
          updated_at = now()
      `;
      saved = {
        userId: user.id,
        age: d.age,
        sex: d.sex,
        heightCm: d.heightCm,
        weightKg: d.weightKg,
        goal: d.goal,
        activityLevel: d.activityLevel,
        dailyCalorieTarget: finalCalories,
        dailyProteinTarget: targets.dailyProteinTarget,
        dailyCarbsTarget: targets.dailyCarbsTarget,
        dailyFatTarget: targets.dailyFatTarget,
        onboardingCompleted: true,
      };
    }

    await syncDailyFlameSummarySafe(user.id, getLocalDateString(d.timezone));
    invalidateUserReadCaches(user.id);
    return NextResponse.json({ profile: saved, calculated: targets }, { headers: NO_STORE });
  } catch (err) {
    await recordAppError({
      route: "PUT /api/profile",
      errorCode: "PROFILE_SAVE_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(
      { error: "Failed to save profile.", errorCode: "PROFILE_SAVE_FAILED" },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });

  const rl = await checkRateLimitDistributed(`profile:del:u:${user.id}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    invalidateUserReadCaches(user.id);
    await invalidateAllUserSessions(user.id);
    await db.delete(users).where(eq(users.id, user.id));
    await destroySession();
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    await recordAppError({
      route: "DELETE /api/profile",
      errorCode: "PROFILE_DELETE_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(
      { error: "Failed to delete account.", errorCode: "PROFILE_DELETE_FAILED" },
      { status: 500, headers: NO_STORE }
    );
  }
}
