import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { userProfiles, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentUser, destroySession } from "@/lib/auth/session";
import { calculateDailyTargets } from "@/lib/nutrition/calculator";
import { verifySameOrigin } from "@/lib/security/csrf";

const profileSchema = z.object({
  age: z.number().int().min(12).max(100),
  sex: z.enum(["male", "female", "other"]),
  heightCm: z.number().min(100).max(250),
  weightKg: z.number().min(30).max(300),
  goal: z.enum(["weight_loss", "maintain", "muscle_gain", "healthy_eating"]),
  activityLevel: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
  exerciseFrequency: z.number().int().min(0).max(14).optional().nullable(),
  exerciseType: z.string().max(100).optional().nullable(),
  sleepHours: z.number().min(2).max(16).optional().nullable(),
  dietaryPreferences: z.string().max(300).optional().nullable(),
  customCalorieTarget: z.number().int().min(1200).max(5000).optional().nullable(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, user.id))
    .limit(1);

  return NextResponse.json({ user, profile: profile ?? null });
}

export async function PUT(req: Request) {
  if (!verifySameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid profile values." }, { status: 400 });
  }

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
      exerciseType: d.exerciseType ?? null,
      sleepHours: d.sleepHours ?? null,
      dietaryPreferences: d.dietaryPreferences ?? null,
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
        exerciseType: d.exerciseType ?? null,
        sleepHours: d.sleepHours ?? null,
        dietaryPreferences: d.dietaryPreferences ?? null,
        dailyCalorieTarget: finalCalories,
        dailyProteinTarget: targets.dailyProteinTarget,
        dailyCarbsTarget: targets.dailyCarbsTarget,
        dailyFatTarget: targets.dailyFatTarget,
        onboardingCompleted: true,
        updatedAt: new Date(),
      },
    })
    .returning();

  return NextResponse.json({ profile: saved, calculated: targets });
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await db.delete(users).where(eq(users.id, user.id));
  await destroySession();
  return NextResponse.json({ ok: true });
}
