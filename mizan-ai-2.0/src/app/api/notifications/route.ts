import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import {
  evaluateAndDispatchForUser,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/notifications/notification-store";

const NO_STORE = { "Cache-Control": "no-store, private" };

const patchNotificationSchema = z.union([
  z.object({
    markAllRead: z.literal(true),
  }),
  z.object({
    id: z.string().uuid(),
    clicked: z.boolean().optional().default(false),
  }),
]);

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`notif:get:${user.id}`, 45, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const url = new URL(req.url);
  const shouldEvaluate = url.searchParams.get("evaluate") === "1";
  const localeParam = url.searchParams.get("locale");
  const localeOverride = localeParam === "en" ? "en" : localeParam === "ar" ? "ar" : undefined;
  const limitParam = Number(url.searchParams.get("limit") || "25");
  const limit = Number.isFinite(limitParam) ? Math.min(50, Math.max(1, limitParam)) : 25;

  try {
    if (shouldEvaluate) {
      await evaluateAndDispatchForUser(user.id, {
        localeOverride,
        allowAiCopy: false, // Fast deterministic evaluation on UI load; AI copy used in scheduled dispatch
      }).catch(() => {});
    }

    const data = await listUserNotifications(user.id, limit);
    return NextResponse.json(data, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to load notifications." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`notif:patch:${user.id}`, 45, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = patchNotificationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid notification update payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    if ("markAllRead" in parsed.data) {
      const updated = await markAllNotificationsRead(user.id);
      return NextResponse.json({ ok: true, updated }, { headers: NO_STORE });
    }
    const ok = await markNotificationRead(user.id, parsed.data.id, parsed.data.clicked);
    if (!ok) {
      return NextResponse.json({ error: "Notification not found." }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to update notification." },
      { status: 500, headers: NO_STORE }
    );
  }
}
