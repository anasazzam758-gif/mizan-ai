import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { eq, and, gt } from "drizzle-orm";

export const SESSION_COOKIE_NAME = "mizan_session";
const SESSION_TTL_DAYS = 14;
const SESSION_ROTATE_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000;

export type Role = "GUEST" | "USER" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN";

export const ROLE_RANK: Record<Role, number> = {
  GUEST: 0,
  USER: 1,
  MODERATOR: 2,
  ADMIN: 3,
  SUPER_ADMIN: 4,
};

export function hasMinRole(role: string | null | undefined, minRole: Role): boolean {
  const normalized = (role || "GUEST").toUpperCase() as Role;
  const rank = ROLE_RANK[normalized] ?? 0;
  return rank >= ROLE_RANK[minRole];
}

export function isModeratorOrAbove(role?: string | null): boolean {
  return hasMinRole(role, "MODERATOR");
}

export function isAdminRole(role?: string | null): boolean {
  return hasMinRole(role, "ADMIN");
}

export function isSuperAdmin(role?: string | null): boolean {
  return hasMinRole(role, "SUPER_ADMIN");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const cookieStore = await cookies();

  // Revoke any pre-existing session cookie to prevent session fixation / orphaned sessions
  const existingRaw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (existingRaw) {
    try {
      await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(existingRaw)));
    } catch {
      // Best-effort cleanup of prior session
    }
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<{ ok: boolean }> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  let dbDeleted = true;

  try {
    if (rawToken) {
      await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(rawToken)));
    }
  } catch {
    dbDeleted = false;
  } finally {
    cookieStore.delete(SESSION_COOKIE_NAME);
  }

  return { ok: dbDeleted };
}

export async function invalidateAllUserSessions(userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!rawToken) return null;

    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const rows = await db
      .select({
        sessionId: sessions.id,
        expiresAt: sessions.expiresAt,
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    // Sliding session rotation when less than 7 days remain
    const remainingMs = new Date(row.expiresAt).getTime() - now.getTime();
    if (remainingMs > 0 && remainingMs < SESSION_ROTATE_THRESHOLD_MS) {
      try {
        const rotatedRaw = randomBytes(32).toString("hex");
        const rotatedHash = hashToken(rotatedRaw);
        const newExpiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
        await db
          .update(sessions)
          .set({ tokenHash: rotatedHash, expiresAt: newExpiresAt })
          .where(eq(sessions.id, row.sessionId));
        cookieStore.set(SESSION_COOKIE_NAME, rotatedRaw, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          expires: newExpiresAt,
        });
      } catch {
        // Safe in read-only Server Component contexts where setting cookies is disallowed
      }
    }

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
    };
  } catch {
    return null;
  }
}
