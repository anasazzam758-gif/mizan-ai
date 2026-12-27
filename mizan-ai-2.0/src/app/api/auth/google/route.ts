import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "crypto";
import { getEnvClean, getAppOrigin } from "@/lib/security/env";

export async function GET(req: Request) {
  const clientId = getEnvClean("GOOGLE_CLIENT_ID");
  if (!clientId) {
    return NextResponse.json({ error: "Google sign-in is not configured." }, { status: 500 });
  }

  const { origin, isLocal } = getAppOrigin(req);
  const state = randomBytes(16).toString("hex");
  const cookieStore = await cookies();
  cookieStore.set("google_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: !isLocal,
    path: "/",
    maxAge: 600,
  });

  const redirectUri = `${origin}/api/auth/google/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });

  return NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
}
