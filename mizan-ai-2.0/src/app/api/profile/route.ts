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
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { sanitizeUntrustedData } from "@/lib/security/prompt-guard";

const NO_STORE = { "Cache-Control": "no-store, private" };

const profileSchema = z.object({
  age: z.number().int().min(12).max(100),
  sex: z.enum(["male", "female", "other"]),
  heightCm: z.number().finite().min(100).max(250),
  weightKg: z.number().finite().min(30).max(300),
  goal: z.enum(["weight_loss", "maintain", "muscle_gain", "healthy_eating"]),
  activityLevel: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
  exerciseFrequency: z.number().int().min(0).max(14).optional().nullable(),
  exerciseType: z.string().max(100).optional().nullable(),
  sleepHours: z.number().finite().min(2).max(16).optional().nullable(),
  dietaryPreferences: z.string().max(300).optional().nullable(),
  customCalorieTarget: z.number().int().min(1200).max(5000).optional().nullable(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });

  try {
    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, user.id))
      .limit(1);

    return NextResponse.json({ user, profile: profile ?? null }, { headers: NO_STORE });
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
    });

    const finalCalories = d.customCalorieTarget ?? targets.dailyCalorieTarget;
    const cleanExerciseType = d.exerciseType ? sanitizeUntrustedData(d.exerciseType, 100) : null;
    const cleanDietPrefs = d.dietaryPreferences
      ? sanitizeUntrustedData(d.dietaryPreferences, 300)
      : null;

    const [saved] = await db
      .insert(userProfiles)
      .values({
        userId: user.id,
        age: d.age,
        sex: d.sex,
        heightCm: d.heightCm,
        weightKg: d.weightKg,
        goal: d.goal,
        activityLevel: d.activityLevel,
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
          goal: d.goal,
          activityLevel: d.activityLevel,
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
    await invalidateAllUserSessions(user.id);
    await db.delete(users).where(eq(users.id, user.id));
    await destroySession();
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to delete account." }, { status: 500, headers: NO_STORE });
  }
}
