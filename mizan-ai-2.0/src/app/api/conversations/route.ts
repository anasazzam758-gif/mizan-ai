import { NextResponse } from "next/server";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ conversations: [] }, { headers: NO_STORE });

  try {
    const list = await db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, user.id))
      .orderBy(desc(conversations.updatedAt))
      .limit(40);

    return NextResponse.json({ conversations: list }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to load conversations." }, { status: 500, headers: NO_STORE });
  }
}
