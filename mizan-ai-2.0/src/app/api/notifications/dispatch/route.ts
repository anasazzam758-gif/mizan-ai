import { NextResponse } from "next/server";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { getEnvClean } from "@/lib/security/env";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { runScheduledNotificationBatch } from "@/lib/notifications/notification-store";

const NO_STORE = { "Cache-Control": "no-store, private" };

function verifyCronSecret(req: Request): boolean {
  const expected = getEnvClean("CRON_SECRET");
  if (!expected || expected.length < 16) return false;
  const authHeader = (req.headers.get("authorization") || "").trim();
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token || token.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(token), Buffer.from(expected));
  } catch {
    return false;
  }
}

async function executeDispatch(req: Request, allowAdminFallback: boolean) {
  const requestId = randomUUID();
  const isCronAuthorized = verifyCronSecret(req);

  if (!isCronAuthorized) {
    if (!allowAdminFallback) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
    }
    if (!verifySameOrigin(req)) {
      return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
    }
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
    }
    if (!isAdminRole(user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
    }
  }

  const rl = await checkRateLimitDistributed("notif:dispatch:global", 6, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Dispatch rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const result = await runScheduledNotificationBatch({
      limit: 50,
      allowAiCopy: true,
      requestId,
    });
    return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Scheduled notification dispatch failed." },
      { status: 500, headers: NO_STORE }
    );
  }
}

// Vercel Cron invokes GET with Authorization: Bearer <CRON_SECRET>
export async function GET(req: Request) {
  return executeDispatch(req, false);
}

export async function POST(req: Request) {
  return executeDispatch(req, true);
}
