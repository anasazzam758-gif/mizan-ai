import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import {
  readRecentUserReports,
  updateUserReportStatus,
  REPORT_STATUSES,
  REPORT_SEVERITIES,
  SUBMISSION_TYPES,
  IMPROVEMENT_TASKS,
  type ReportStatus,
  type ReportSeverity,
  type SubmissionType,
} from "@/lib/monitoring/user-reports";

const NO_STORE = { "Cache-Control": "no-store, private" };

const patchSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(REPORT_STATUSES),
  adminNote: z.string().trim().max(600).optional().nullable(),
  severity: z.enum(REPORT_SEVERITIES).optional(),
  improvementTask: z.enum(IMPROVEMENT_TASKS).optional(),
});

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  if (!isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`admin:reports:u:${user.id}`, 40, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const url = new URL(req.url);
  const parsedDays = Number(url.searchParams.get("days") ?? 30);
  const parsedLimit = Number(url.searchParams.get("limit") ?? 100);
  const rawType = url.searchParams.get("type") || undefined;
  const rawStatus = url.searchParams.get("status") || undefined;
  const rawSeverity = url.searchParams.get("severity") || undefined;
  const category = url.searchParams.get("category") || undefined;
  const search = url.searchParams.get("search") || undefined;

  const submissionType =
    rawType === "feedback_and_contact"
      ? "feedback_and_contact"
      : rawType && SUBMISSION_TYPES.includes(rawType as SubmissionType)
      ? (rawType as SubmissionType)
      : undefined;

  const status =
    rawStatus && REPORT_STATUSES.includes(rawStatus as ReportStatus)
      ? (rawStatus as ReportStatus)
      : undefined;

  const severity =
    rawSeverity && REPORT_SEVERITIES.includes(rawSeverity as ReportSeverity)
      ? (rawSeverity as ReportSeverity)
      : undefined;

  const days = Number.isFinite(parsedDays) ? Math.min(90, Math.max(1, Math.floor(parsedDays))) : 30;
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(300, Math.max(1, Math.floor(parsedLimit)))
    : 100;

  const reports = await readRecentUserReports({
    days,
    limit,
    submissionType,
    status,
    severity,
    category,
    search,
  });

  return NextResponse.json({ reports, count: reports.length, days }, { headers: NO_STORE });
}

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  if (!isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`admin:reports:patch:u:${user.id}`, 40, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid report status update." },
      { status: 400, headers: NO_STORE }
    );
  }

  const updated = await updateUserReportStatus(
    parsed.data.id,
    parsed.data.status,
    parsed.data.adminNote ?? null,
    {
      severity: parsed.data.severity,
      improvementTask: parsed.data.improvementTask,
    }
  );
  if (!updated) {
    return NextResponse.json({ error: "Report not found." }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json({ report: updated }, { headers: NO_STORE });
}
