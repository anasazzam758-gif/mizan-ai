import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users, userProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword, validatePasswordStrength } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { claimGuestSessionForUser } from "@/lib/auth/guest";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import { verifySameOrigin } from "@/lib/security/csrf";

const signUpSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(100),
});

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }

  const ip = getClientIp(req);
  const rl = await checkRateLimitDistributed(`signup:ip:${ip}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-up attempts. Try again later." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = signUpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide a valid name, email, and password (8+ chars with a letter and number)." },
      { status: 400, headers: NO_STORE }
    );
  }

  const pwCheck = validatePasswordStrength(parsed.data.password);
  if (!pwCheck.valid) {
    return NextResponse.json(
      { error: pwCheck.reason || "Password does not meet security requirements." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
      // Equalize timing and use non-enumerating guidance
      hashPassword(parsed.data.password);
      return NextResponse.json(
        { error: "Unable to create account with these details. If you already have an account, please sign in." },
        { status: 409, headers: NO_STORE }
      );
    }

    const [created] = await db
      .insert(users)
      .values({
        name: parsed.data.name,
        email,
        passwordHash: hashPassword(parsed.data.password),
        role: "USER", // Never accept role from request body
      })
      .returning({ id: users.id, name: users.name, email: users.email, role: users.role });

    await db.insert(userProfiles).values({ userId: created.id }).onConflictDoNothing();
    await createSession(created.id);
    const migratedConversations = await claimGuestSessionForUser(created.id);

    return NextResponse.json(
      { user: created, migratedConversations },
      { status: 201, headers: NO_STORE }
    );
  } catch {
    return NextResponse.json({ error: "Registration failed." }, { status: 500, headers: NO_STORE });
  }
}
