import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users, userProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createSession } from "@/lib/auth/session";
import { claimGuestSessionForUser } from "@/lib/auth/guest";
import { getEnvClean, getAppOrigin } from "@/lib/security/env";
import { logEvent } from "@/lib/security/logger";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const { origin } = getAppOrigin(req);

  const clientId = getEnvClean("GOOGLE_CLIENT_ID");
  const clientSecret = getEnvClean("GOOGLE_CLIENT_SECRET");

  const cookieStore = await cookies();
  const savedState = cookieStore.get("google_oauth_state")?.value;
  cookieStore.delete("google_oauth_state");

  if (!code || !state || state !== savedState) {
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_state`);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(`${origin}/sign-in?error=oauth_token`);
    }

    const tokenData = await tokenRes.json();
    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileRes.json();

    const email = String(profile.email || "").toLowerCase().trim();
    const googleId = String(profile.id || "");
    const name = String(profile.name || email.split("@")[0]);

    if (!email) {
      return NextResponse.redirect(`${origin}/sign-in?error=no_email`);
    }

    let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user) {
      const [created] = await db
        .insert(users)
        .values({ name, email, googleId, role: "USER" })
        .returning();
      user = created;
      await db.insert(userProfiles).values({ userId: user.id }).onConflictDoNothing();
    } else if (!user.googleId) {
      await db.update(users).set({ googleId }).where(eq(users.id, user.id));
    }

    await createSession(user.id);
    await claimGuestSessionForUser(user.id);

    return NextResponse.redirect(user.role === "SUPER_ADMIN" ? `${origin}/admin` : `${origin}/`);
  } catch (err) {
    logEvent("error", "google_oauth_callback_failed", { error: String(err) });
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_failed`);
  }
}
