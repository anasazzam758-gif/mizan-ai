import { NextResponse } from "next/server";
import { z } from "zod";
import { db, sql as neonSql } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword, validatePasswordStrength } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { claimGuestSessionForUser } from "@/lib/auth/guest";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import { verifySameOrigin } from "@/lib/security/csrf";
import { logEvent } from "@/lib/security/logger";
import { recordAppError } from "@/lib/monitoring/error-tracker";

const signUpSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(100),
});

const NO_STORE = { "Cache-Control": "no-store, private" };

function extractPgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const rec = err as Record<string, unknown>;
  if (typeof rec.code === "string") return rec.code;
  if (rec.cause && typeof rec.cause === "object") {
    const causeRec = rec.cause as Record<string, unknown>;
    if (typeof causeRec.code === "string") return causeRec.code;
  }
  return undefined;
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid origin", errorCode: "INVALID_ORIGIN" },
      { status: 403, headers: NO_STORE }
    );
  }

  const ip = getClientIp(req);
  const rl = await checkRateLimitDistributed(`signup:ip:${ip}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: "Too many sign-up attempts. Try again later.",
        errorCode: "RATE_LIMITED",
      },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload.", errorCode: "INVALID_PAYLOAD" },
      { status: 400, headers: NO_STORE }
    );
  }

  const parsed = signUpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Please provide a valid name, email, and password (8+ chars with a letter and number).",
        errorCode: "INVALID_INPUT",
      },
      { status: 400, headers: NO_STORE }
    );
  }

  const pwCheck = validatePasswordStrength(parsed.data.password);
  if (!pwCheck.valid) {
    return NextResponse.json(
      {
        error: pwCheck.reason || "Password does not meet security requirements.",
        errorCode: "WEAK_PASSWORD",
      },
      { status: 400, headers: NO_STORE }
    );
  }

  let createdUserId: string | null = null;
  try {
    const email = parsed.data.email.toLowerCase();
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing) {
      // Equalize timing and use non-enumerating guidance
      hashPassword(parsed.data.password);
      return NextResponse.json(
        {
          error: "Unable to create account with these details. If you already have an account, please sign in.",
          errorCode: "EMAIL_EXISTS",
        },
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

    createdUserId = created.id;

    // Minimal resilient profile bootstrap: references only user_id so schema lag on optional
    // profile columns can never break account registration or orphan newly created users.
    try {
      await neonSql`INSERT INTO mizan_profiles (user_id) VALUES (${created.id}) ON CONFLICT (user_id) DO NOTHING`;
    } catch (profileErr) {
      logEvent("warn", "sign_up_profile_bootstrap_skipped", {
        userId: created.id,
        pgCode: extractPgErrorCode(profileErr) ?? "unknown",
        message: profileErr instanceof Error ? profileErr.message.slice(0, 180) : "unknown",
      });
    }

    try {
      await createSession(created.id);
    } catch (sessionErr) {
      // Roll back newly created user row so failed session creation never leaves an orphaned account
      try {
        await db.delete(users).where(eq(users.id, created.id));
      } catch {
        // best-effort cleanup
      }
      logEvent("error", "sign_up_session_failed", {
        pgCode: extractPgErrorCode(sessionErr) ?? "unknown",
        message: sessionErr instanceof Error ? sessionErr.message.slice(0, 180) : "unknown",
      });
      return NextResponse.json(
        {
          error: "Could not complete sign-in after creating your account. Please try again.",
          errorCode: "SESSION_FAILED",
        },
        { status: 500, headers: NO_STORE }
      );
    }

    const migratedConversations = await claimGuestSessionForUser(created.id);

    return NextResponse.json(
      { user: created, migratedConversations },
      { status: 201, headers: NO_STORE }
    );
  } catch (err) {
    const pgCode = extractPgErrorCode(err);
    if (pgCode === "23505") {
      return NextResponse.json(
        {
          error: "Unable to create account with these details. If you already have an account, please sign in.",
          errorCode: "EMAIL_EXISTS",
        },
        { status: 409, headers: NO_STORE }
      );
    }

    if (createdUserId) {
      try {
        await db.delete(users).where(eq(users.id, createdUserId));
      } catch {
        // best-effort cleanup
      }
    }

    logEvent("error", "sign_up_failed", {
      pgCode: pgCode ?? "unknown",
      message: err instanceof Error ? err.message.slice(0, 240) : "unknown",
    });
    await recordAppError({
      route: "POST /api/auth/sign-up",
      errorCode: "REGISTRATION_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userEmail: parsed.data.email.toLowerCase(),
      userName: parsed.data.name,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent"),
      metadata: { pgCode: pgCode ?? "unknown" },
    });

    return NextResponse.json(
      { error: "Registration failed.", errorCode: "REGISTRATION_FAILED" },
      { status: 500, headers: NO_STORE }
    );
  }
}
