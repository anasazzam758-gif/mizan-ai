import { NextResponse } from "next/server";
import { db, sql } from "@/db";
import { users, meals, conversations } from "@/db/schema";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [uCount] = await db.select({ count: sql<number>`COUNT(*)::int` }).from(users);
  const [mCount] = await db.select({ count: sql<number>`COUNT(*)::int` }).from(meals);
  const [cCount] = await db.select({ count: sql<number>`COUNT(*)::int` }).from(conversations);

  let foodsCount = 0;
  try {
    const fRows = (await sql`SELECT COUNT(*)::int AS count FROM foods`) as { count: number }[];
    foodsCount = Number(fRows[0]?.count || 0);
  } catch {
    foodsCount = 0;
  }

  return NextResponse.json({
    usersCount: uCount?.count ?? 0,
    mealsCount: mCount?.count ?? 0,
    conversationsCount: cCount?.count ?? 0,
    foodsCount,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
}
