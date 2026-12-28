import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "crypto";
import { getEnvClean, getAppOrigin } from "@/lib/security/env";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import { logEvent } from "@/lib/security/logger";

function toBase64Url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function GET(req: Request) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitDistributed(`oauth:google:${ip}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in requests. Please wait." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { origin, isLocal } = getAppOrigin(req);
  const clientId = getEnvClean("GOOGLE_CLIENT_ID");
  const clientSecret = getEnvClean("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    logEvent("error", "google_oauth_not_configured", {
      hasClientId: Boolean(clientId),
      hasClientSecret: Boolean(clientSecret),
    });
    return NextResponse.redirect(`${origin}/sign-in?error=oauth_config`);
  }

  const state = randomBytes(24).toString("hex");
  const codeVerifier = toBase64Url(randomBytes(32));
  const codeChallenge = toBase64Url(createHash("sha256").update(codeVerifier).digest());

  const cookieOpts = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: !isLocal,
    path: "/",
    maxAge: 600,
  };

  // Set via both cookies() store and response.cookies for maximum compatibility across runtimes & tests
  const cookieStore = await cookies();
  cookieStore.set("google_oauth_state", state, cookieOpts);
  cookieStore.set("google_oauth_verifier", codeVerifier, cookieOpts);

  const redirectUri = `${origin}/api/auth/google/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });

  const res = NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
  res.cookies.set("google_oauth_state", state, cookieOpts);
  res.cookies.set("google_oauth_verifier", codeVerifier, cookieOpts);
  return res;
}
