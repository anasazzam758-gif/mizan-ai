import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { verifyPasswordConstantTime } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { claimGuestSessionForUser } from "@/lib/auth/guest";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import { verifySameOrigin } from "@/lib/security/csrf";

const signInSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(100),
});

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }

  const ip = getClientIp(req);
  const ipRl = await checkRateLimitDistributed(`signin:ip:${ip}`, 15, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait a few minutes." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(ipRl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = signInSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 400, headers: NO_STORE });
  }

  const email = parsed.data.email.toLowerCase();
  const acctRl = await checkRateLimitDistributed(`signin:acct:${email}`, 10, 15 * 60 * 1000);
  if (!acctRl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts for this account. Please wait a few minutes." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(acctRl.retryAfterSec) } }
    );
  }

  try {
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    const passwordValid = verifyPasswordConstantTime(parsed.data.password, user?.passwordHash);
    if (!user || !passwordValid) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401, headers: NO_STORE }
      );
    }

    await createSession(user.id);
    const migratedConversations = await claimGuestSessionForUser(user.id);

    return NextResponse.json(
      {
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        migratedConversations,
      },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json({ error: "Sign in failed." }, { status: 500, headers: NO_STORE });
  }
}
