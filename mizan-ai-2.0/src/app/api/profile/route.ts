import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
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

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });

  try {
    const profile = await getOrLoadUserCache(user.id, "profile", 10_000, async () => {
      const [p] = await db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, user.id))
        .limit(1);
      return p ?? null;
    });

    return NextResponse.json({ user, profile }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to load profile." }, { status: 500, headers: NO_STORE });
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
    return NextResponse.json({ error: "Invalid profile values." }, { status: 400, headers: NO_STORE });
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

    const [saved] = await db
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

    await syncDailyFlameSummarySafe(user.id, getLocalDateString(d.timezone));
    invalidateUserReadCaches(user.id);
    return NextResponse.json({ profile: saved, calculated: targets }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to save profile." }, { status: 500, headers: NO_STORE });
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
  } catch {
    return NextResponse.json({ error: "Failed to delete account." }, { status: 500, headers: NO_STORE });
  }
}
