import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { db } from "@/db";
import { guestSessions, conversations } from "@/db/schema";
import { eq, and, isNull, gt } from "drizzle-orm";
import { hashToken } from "./session";

export const GUEST_COOKIE_NAME = "mizan_guest";
export const MAX_GUEST_MESSAGES = 3;

export async function getOrCreateGuestSession() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(GUEST_COOKIE_NAME)?.value;

  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    const [existing] = await db
      .select()
      .from(guestSessions)
      .where(
        and(
          eq(guestSessions.tokenHash, tokenHash),
          isNull(guestSessions.claimedByUserId),
          gt(guestSessions.expiresAt, new Date())
        )
      )
      .limit(1);
    if (existing) return existing;
  }

  const newToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(newToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const [created] = await db
    .insert(guestSessions)
    .values({ tokenHash, messageCount: 0, expiresAt })
    .returning();

  cookieStore.set(GUEST_COOKIE_NAME, newToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return created;
}

/**
 * Safely migrates eligible unclaimed guest conversations to an authenticated user
 * upon sign-in or sign-up. Validates server-side token hash and marks session claimed
 * so it can never be reused or hijacked.
 */
export async function claimGuestSessionForUser(userId: string): Promise<number> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(GUEST_COOKIE_NAME)?.value;
    if (!rawToken) return 0;

    const tokenHash = hashToken(rawToken);
    const [guest] = await db
      .select()
      .from(guestSessions)
      .where(
        and(
          eq(guestSessions.tokenHash, tokenHash),
          isNull(guestSessions.claimedByUserId),
          gt(guestSessions.expiresAt, new Date())
        )
      )
      .limit(1);

    if (!guest) {
      cookieStore.delete(GUEST_COOKIE_NAME);
      return 0;
    }

    // Mark guest session claimed first (atomic ownership lock)
    await db
      .update(guestSessions)
      .set({ claimedByUserId: userId })
      .where(and(eq(guestSessions.id, guest.id), isNull(guestSessions.claimedByUserId)));

    // Attach guest conversations to this user
    const moved = await db
      .update(conversations)
      .set({ userId, guestSessionId: null, updatedAt: new Date() })
      .where(and(eq(conversations.guestSessionId, guest.id), isNull(conversations.userId)))
      .returning({ id: conversations.id });

    cookieStore.delete(GUEST_COOKIE_NAME);
    return moved.length;
  } catch {
    return 0;
  }
}
