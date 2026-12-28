import { NextResponse } from "next/server";
import { db, sql as neonSql } from "@/db";
import { users, meals, conversations } from "@/db/schema";
import { count } from "drizzle-orm";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`admin:overview:u:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const [uRes, mRes, cRes, foodsCount] = await Promise.all([
      db.select({ count: count() }).from(users),
      db.select({ count: count() }).from(meals),
      db.select({ count: count() }).from(conversations),
      (async () => {
        try {
          const fRows = (await neonSql`SELECT COUNT(*)::int AS count FROM foods`) as {
            count: number;
          }[];
          return Number(fRows[0]?.count || 0);
        } catch {
          return 0;
        }
      })(),
    ]);

    return NextResponse.json(
      {
        usersCount: uRes[0]?.count ?? 0,
        mealsCount: mRes[0]?.count ?? 0,
        conversationsCount: cRes[0]?.count ?? 0,
        foodsCount,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json({ error: "Failed to load admin overview." }, { status: 500, headers: NO_STORE });
  }
}
