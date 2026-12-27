import { NextResponse } from "next/server";
import { db, sql as neonSql } from "@/db";
import { users, meals, conversations } from "@/db/schema";
import { count } from "drizzle-orm";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [uCount] = await db.select({ count: count() }).from(users);
  const [mCount] = await db.select({ count: count() }).from(meals);
  const [cCount] = await db.select({ count: count() }).from(conversations);

  let foodsCount = 0;
  try {
    const fRows = (await neonSql`SELECT COUNT(*)::int AS count FROM foods`) as {
      count: number;
    }[];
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