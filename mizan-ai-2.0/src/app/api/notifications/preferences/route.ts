import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { notificationPreferencesSchema } from "@/lib/notifications/notification-engine";
import {
  getUserNotificationPreferences,
  upsertUserNotificationPreferences,
} from "@/lib/notifications/notification-store";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  try {
    const preferences = await getUserNotificationPreferences(user.id);
    return NextResponse.json({ preferences }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to load notification preferences." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function PUT(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`notif:prefs:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many preference updates." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = notificationPreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid notification preferences." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const preferences = await upsertUserNotificationPreferences(user.id, parsed.data);
    return NextResponse.json({ ok: true, preferences }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to save notification preferences." },
      { status: 500, headers: NO_STORE }
    );
  }
}
