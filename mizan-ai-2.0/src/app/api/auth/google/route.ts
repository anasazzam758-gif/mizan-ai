import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "crypto";
import { getEnvClean, getAppOrigin } from "@/lib/security/env";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";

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

  const clientId = getEnvClean("GOOGLE_CLIENT_ID");
  if (!clientId) {
    return NextResponse.json({ error: "Google sign-in is not configured." }, { status: 500 });
  }

  const { origin, isLocal } = getAppOrigin(req);
  const state = randomBytes(24).toString("hex");
  const codeVerifier = toBase64Url(randomBytes(32));
  const codeChallenge = toBase64Url(createHash("sha256").update(codeVerifier).digest());

  const cookieStore = await cookies();
  const cookieOpts = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: !isLocal,
    path: "/",
    maxAge: 600,
  };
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

  return NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
}
