import { NextResponse } from "next/server";
import { db } from "@/db";
import { meals, userProfiles } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  const url = new URL(req.url);
  const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);

  if (!user) {
    return NextResponse.json({
      authenticated: false,
      targets: { calories: 2000, protein: 130, carbs: 220, fat: 65 },
      consumed: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      meals: [],
    });
  }

  const [profile] = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, user.id))
    .limit(1);

  const todayMeals = await db
    .select()
    .from(meals)
    .where(and(eq(meals.userId, user.id), eq(meals.loggedDate, date)))
    .orderBy(desc(meals.createdAt));

  const consumed = todayMeals.reduce(
    (acc, m) => ({
      calories: acc.calories + Math.round(m.calories),
      protein: Math.round((acc.protein + m.protein) * 10) / 10,
      carbs: Math.round((acc.carbs + m.carbs) * 10) / 10,
      fat: Math.round((acc.fat + m.fat) * 10) / 10,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  return NextResponse.json({
    authenticated: true,
    targets: {
      calories: profile?.dailyCalorieTarget ?? 2000,
      protein: profile?.dailyProteinTarget ?? 130,
      carbs: profile?.dailyCarbsTarget ?? 220,
      fat: profile?.dailyFatTarget ?? 65,
    },
    consumed,
    meals: todayMeals,
  });
}
