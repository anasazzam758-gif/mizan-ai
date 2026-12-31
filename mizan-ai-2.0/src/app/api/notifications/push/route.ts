import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { getVapidConfig, isValidPushEndpoint } from "@/lib/notifications/web-push";
import {
  deliverPushForNotificationDetailed,
  getUserNotificationPreferences,
  listUserPushSubscriptions,
  removePushSubscription,
  upsertPushSubscription,
} from "@/lib/notifications/notification-store";

const NO_STORE = { "Cache-Control": "no-store, private" };

const subscribeSchema = z.object({
  endpoint: z.string().trim().url().max(1024),
  keys: z.object({
    p256dh: z.string().trim().min(40).max(200),
    auth: z.string().trim().min(16).max(64),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().url().max(1024).optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  try {
    const vapid = getVapidConfig();
    const subscriptions = await listUserPushSubscriptions(user.id);
    return NextResponse.json(
      {
        pushConfigured: vapid.configured,
        vapidPublicKey: vapid.configured ? vapid.publicKey : null,
        activeCount: subscriptions.filter((s) => s.active).length,
        subscriptions,
      },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to load push subscription status." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`notif:push:${user.id}`, 12, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many push subscription requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success || !isValidPushEndpoint(parsed.data.endpoint)) {
    return NextResponse.json(
      { error: "Invalid or disallowed push subscription." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const res = await upsertPushSubscription(
      user.id,
      parsed.data,
      req.headers.get("user-agent")
    );
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error || "Could not save subscription." },
        { status: 400, headers: NO_STORE }
      );
    }
    return NextResponse.json({ ok: true, id: res.id }, { status: 201, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to save push subscription." },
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

  const rl = await checkRateLimitDistributed(`notif:push-test:${user.id}`, 3, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Please wait a moment before sending another test push." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  if (!getVapidConfig().configured) {
    return NextResponse.json(
      { error: "VAPID keys are not configured on the server yet." },
      { status: 503, headers: NO_STORE }
    );
  }

  try {
    const prefs = await getUserNotificationPreferences(user.id);
    const isEn = prefs.language === "en";
    const title = isEn ? "Mizanak Push Active! 🔔" : "إشعارات ميزانك شغّالة! 🔔";
    const body = isEn
      ? "Great! Mizanak can now send you smart, gentle reminders even when the app is closed."
      : "ممتاز! صار بإمكان ميزانك يبعثلك إشعارات ذكية ولطيفة حتى وأنت خارج الموقع 💚";

    // Persist test notification + deliver real Web Push to active subscriptions
    const { sql: neonSql } = await import("@/db");
    const dedupeKey = `account_system:push_test:${Date.now()}`;
    const inserted = (await neonSql`
      INSERT INTO mizan_notifications (
        user_id, category, priority, title, body, action_url, dedupe_key, reason_code, ai_generated
      ) VALUES (
        ${user.id}::uuid, 'account_system', 'normal', ${title}, ${body}, '/', ${dedupeKey}, 'user_push_test', false
      )
      RETURNING id, user_id, category, priority, title, body, action_url, dedupe_key, reason_code, ai_generated, read_at, clicked_at, created_at
    `) as Record<string, unknown>[];

    const row = inserted[0];
    const delivery = await deliverPushForNotificationDetailed(
      {
        id: String(row.id),
        userId: user.id,
        category: "account_system",
        priority: "normal",
        title,
        body,
        actionUrl: "/",
        dedupeKey,
        reasonCode: "user_push_test",
        aiGenerated: false,
        readAt: null,
        clickedAt: null,
        createdAt: new Date().toISOString(),
      },
      body,
      prefs.language
    );

    return NextResponse.json(
      {
        ok: delivery.sentCount > 0,
        sentCount: delivery.sentCount,
        activeSubscriptions: delivery.activeSubscriptions,
        httpStatus: delivery.lastHttpStatus,
        error:
          delivery.sentCount === 0
            ? delivery.activeSubscriptions === 0
              ? "No active push device registered for this account yet. Tap Enable Push first."
              : delivery.lastError || "Push service rejected the notification."
            : null,
      },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to send test push notification." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  let endpoint: string | undefined;
  try {
    const body = await req.json();
    const parsed = unsubscribeSchema.safeParse(body);
    if (parsed.success) endpoint = parsed.data.endpoint;
  } catch {
    // Allow empty body to remove all user push subscriptions
  }

  try {
    const removed = await removePushSubscription(user.id, endpoint);
    return NextResponse.json({ ok: true, removed }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to remove push subscription." },
      { status: 500, headers: NO_STORE }
    );
  }
}
