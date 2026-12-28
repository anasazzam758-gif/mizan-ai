import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { timingSafeEqual } from "crypto";
import { db, sql as neonSql } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createSession, isAdminRole } from "@/lib/auth/session";
import { claimGuestSessionForUser } from "@/lib/auth/guest";
import { getEnvClean, getAppOrigin } from "@/lib/security/env";
import { getClientIp } from "@/lib/security/rate-limit";
import { logEvent } from "@/lib/security/logger";
import { recordAppError } from "@/lib/monitoring/error-tracker";

function safeStateEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const providerError = url.searchParams.get("error");
  const { origin } = getAppOrigin(req);

  const clientId = getEnvClean("GOOGLE_CLIENT_ID");
  const clientSecret = getEnvClean("GOOGLE_CLIENT_SECRET");

  const cookieStore = await cookies();
  const savedState = cookieStore.get("google_oauth_state")?.value;
  const codeVerifier = cookieStore.get("google_oauth_verifier")?.value;
  cookieStore.delete("google_oauth_state");
  cookieStore.delete("google_oauth_verifier");

  if (providerError) {
    logEvent("info", "google_oauth_provider_error", { providerError });
    const mapped = providerError === "access_denied" ? "oauth_cancelled" : "oauth_failed";
    return NextResponse.redirect(`${origin}/sign-in?error=${mapped}`);
  }

  if (!clientId || !clientSecret) {
    logEvent("error", "google_oauth_callback_missing_config", {
      hasClientId: Boolean(clientId),
      hasClientSecret: Boolean(clientSecret),
    });
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_config`);
  }

  if (!code || !state || !savedState || !safeStateEquals(state, savedState)) {
    logEvent("warn", "google_oauth_state_invalid", {
      hasCode: Boolean(code),
      hasStateParam: Boolean(state),
      hasStateCookie: Boolean(savedState),
    });
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_state`);
  }

  let newlyCreatedUserId: string | null = null;
  try {
    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenParams = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    });
    if (codeVerifier) {
      tokenParams.set("code_verifier", codeVerifier);
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenParams,
    });

    if (!tokenRes.ok) {
      const errJson = (await tokenRes.json().catch(() => ({}))) as Record<string, unknown>;
      logEvent("error", "google_oauth_token_exchange_failed", {
        status: tokenRes.status,
        googleError: typeof errJson.error === "string" ? errJson.error : "unknown",
        redirectUri,
      });
      return NextResponse.redirect(`${origin}/sign-in?error=oauth_token`);
    }

    const tokenData = await tokenRes.json();
    if (!tokenData?.access_token) {
      logEvent("error", "google_oauth_missing_access_token", {});
      return NextResponse.redirect(`${origin}/sign-in?error=oauth_token`);
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileRes.ok) {
      logEvent("error", "google_oauth_userinfo_failed", { status: profileRes.status });
      return NextResponse.redirect(`${origin}/sign-in?error=oauth_profile`);
    }

    const profile = await profileRes.json();
    const email = String(profile.email || "").toLowerCase().trim();
    const googleId = String(profile.id || "").trim();
    const verifiedEmail = profile.verified_email === true;
    const name = String(profile.name || email.split("@")[0]).slice(0, 80);

    if (!email || !googleId || !verifiedEmail) {
      logEvent("warn", "google_oauth_unverified_email", {
        hasEmail: Boolean(email),
        hasGoogleId: Boolean(googleId),
        verifiedEmail,
      });
      return NextResponse.redirect(`${origin}/sign-in?error=unverified_email`);
    }

    // Look up by googleId first, then by verified email
    let [user] = await db.select().from(users).where(eq(users.googleId, googleId)).limit(1);

    if (!user) {
      const [byEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (byEmail) {
        if (byEmail.googleId && byEmail.googleId !== googleId) {
          logEvent("warn", "google_oauth_id_mismatch", { userId: byEmail.id });
          return NextResponse.redirect(`${origin}/sign-in?error=oauth_conflict`);
        }
        await db
          .update(users)
          .set({ googleId, updatedAt: new Date() })
          .where(eq(users.id, byEmail.id));
        user = { ...byEmail, googleId };
      } else {
        const [created] = await db
          .insert(users)
          .values({ name, email, googleId, role: "USER" })
          .returning();
        user = created;
        newlyCreatedUserId = created.id;

        // Minimal resilient profile bootstrap: never blocks Google sign-in if optional columns lag
        try {
          await neonSql`INSERT INTO mizan_profiles (user_id) VALUES (${user.id}) ON CONFLICT (user_id) DO NOTHING`;
        } catch (profileErr) {
          logEvent("warn", "google_oauth_profile_bootstrap_skipped", {
            userId: user.id,
            message: profileErr instanceof Error ? profileErr.message.slice(0, 180) : "unknown",
          });
        }
      }
    }

    await createSession(user.id);
    await claimGuestSessionForUser(user.id);

    return NextResponse.redirect(isAdminRole(user.role) ? `${origin}/admin` : `${origin}/`);
  } catch (err) {
    if (newlyCreatedUserId) {
      try {
        await db.delete(users).where(eq(users.id, newlyCreatedUserId));
      } catch {
        // best-effort rollback of incomplete new user
      }
    }
    logEvent("error", "google_oauth_callback_failed", {
      error: err instanceof Error ? err.message.slice(0, 240) : "unknown",
    });
    await recordAppError({
      route: "GET /api/auth/google/callback",
      errorCode: "GOOGLE_OAUTH_CALLBACK_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_failed`);
  }
}
