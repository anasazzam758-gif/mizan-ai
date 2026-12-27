import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { timingSafeEqual } from "crypto";
import { db } from "@/db";
import { users, userProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createSession, isAdminRole } from "@/lib/auth/session";
import { claimGuestSessionForUser } from "@/lib/auth/guest";
import { getEnvClean, getAppOrigin } from "@/lib/security/env";
import { logEvent } from "@/lib/security/logger";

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
  const { origin } = getAppOrigin(req);

  const clientId = getEnvClean("GOOGLE_CLIENT_ID");
  const clientSecret = getEnvClean("GOOGLE_CLIENT_SECRET");

  const cookieStore = await cookies();
  const savedState = cookieStore.get("google_oauth_state")?.value;
  const codeVerifier = cookieStore.get("google_oauth_verifier")?.value;
  cookieStore.delete("google_oauth_state");
  cookieStore.delete("google_oauth_verifier");

  if (!code || !state || !savedState || !safeStateEquals(state, savedState)) {
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_state`);
  }

  try {
    const tokenParams = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: `${origin}/api/auth/google/callback`,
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
      return NextResponse.redirect(`${origin}/sign-in?error=oauth_token`);
    }

    const tokenData = await tokenRes.json();
    if (!tokenData?.access_token) {
      return NextResponse.redirect(`${origin}/sign-in?error=oauth_token`);
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileRes.ok) {
      return NextResponse.redirect(`${origin}/sign-in?error=oauth_profile`);
    }

    const profile = await profileRes.json();
    const email = String(profile.email || "").toLowerCase().trim();
    const googleId = String(profile.id || "").trim();
    const verifiedEmail = profile.verified_email === true;
    const name = String(profile.name || email.split("@")[0]).slice(0, 80);

    if (!email || !googleId || !verifiedEmail) {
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
        await db.insert(userProfiles).values({ userId: user.id }).onConflictDoNothing();
      }
    }

    await createSession(user.id);
    await claimGuestSessionForUser(user.id);

    return NextResponse.redirect(isAdminRole(user.role) ? `${origin}/admin` : `${origin}/`);
  } catch (err) {
    logEvent("error", "google_oauth_callback_failed", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_failed`);
  }
}
