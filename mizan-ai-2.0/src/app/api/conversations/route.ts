import { NextResponse } from "next/server";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { eq, desc, and, lt } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ conversations: [], nextCursor: null }, { headers: NO_STORE });

  const url = new URL(req.url);
  const rawLimit = Number(url.searchParams.get("limit") ?? 40);
  const limit = Number.isFinite(rawLimit) ? Math.min(60, Math.max(1, Math.floor(rawLimit))) : 40;
  const cursorRaw = url.searchParams.get("cursor");
  const cursorDate = cursorRaw ? new Date(cursorRaw) : null;
  const hasValidCursor = cursorDate !== null && Number.isFinite(cursorDate.getTime());

  try {
    const whereClause = hasValidCursor
      ? and(eq(conversations.userId, user.id), lt(conversations.updatedAt, cursorDate!))
      : eq(conversations.userId, user.id);

    // Lean projection + cursor-based pagination (no SELECT *)
    const rows = await db
      .select({
        id: conversations.id,
        title: conversations.title,
        createdAt: conversations.createdAt,
        updatedAt: conversations.updatedAt,
      })
      .from(conversations)
      .where(whereClause)
      .orderBy(desc(conversations.updatedAt))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const list = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor =
      hasMore && list[list.length - 1]?.updatedAt
        ? list[list.length - 1].updatedAt.toISOString()
        : null;

    return NextResponse.json({ conversations: list, nextCursor }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to load conversations." }, { status: 500, headers: NO_STORE });
  }
}
