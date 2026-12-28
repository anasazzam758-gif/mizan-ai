import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import {
  getAdminNotificationStats,
  sendSystemAnnouncement,
} from "@/lib/notifications/notification-store";

const NO_STORE = { "Cache-Control": "no-store, private" };

const announcementSchema = z.object({
  titleAr: z.string().trim().min(4).max(80),
  bodyAr: z.string().trim().min(10).max(260),
  titleEn: z.string().trim().min(4).max(80),
  bodyEn: z.string().trim().min(10).max(260),
  actionUrl: z
    .string()
    .trim()
    .max(120)
    .refine((v) => v === "" || v.startsWith("/"), "Relative path required")
    .optional(),
  announcementKey: z
    .string()
    .trim()
    .regex(/^[a-z0-9_-]{4,64}$/i, "Alphanumeric key required"),
});

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const url = new URL(req.url);
  const daysParam = Number(url.searchParams.get("days") || "7");
  const days = Number.isFinite(daysParam) ? Math.min(90, Math.max(1, daysParam)) : 7;

  try {
    const stats = await getAdminNotificationStats(days);
    return NextResponse.json(stats, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to load notification statistics." },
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
  if (!isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`admin:announce:${user.id}`, 5, 60 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many announcements sent recently." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = announcementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid announcement payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const result = await sendSystemAnnouncement({
      adminUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ ok: true, ...result }, { status: 201, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to send system announcement." },
      { status: 500, headers: NO_STORE }
    );
  }
}
