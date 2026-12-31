import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import {
  createUserReport,
  REPORT_CATEGORIES,
  REPORT_SEVERITIES,
  SUBMISSION_TYPES,
} from "@/lib/monitoring/user-reports";
import { notifyAdminsOnUserReport } from "@/lib/monitoring/admin-alerts";
import { recordAppError } from "@/lib/monitoring/error-tracker";

const NO_STORE = { "Cache-Control": "no-store, private" };

const reportSchema = z.object({
  submissionType: z.enum(SUBMISSION_TYPES).optional().default("error_report"),
  category: z.enum(REPORT_CATEGORIES),
  subject: z.string().trim().max(160).optional().nullable(),
  feature: z.string().trim().max(80).optional().nullable(),
  pagePath: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().min(10).max(1500),
  expectedBehavior: z.string().trim().max(600).optional().nullable(),
  actualBehavior: z.string().trim().max(600).optional().nullable(),
  severity: z.enum(REPORT_SEVERITIES).optional().nullable(),
  appVersion: z.string().trim().max(32).optional().nullable(),
  browserInfo: z.string().trim().max(180).optional().nullable(),
  correlationId: z.string().trim().max(80).optional().nullable(),
  contactEmail: z
    .string()
    .trim()
    .email()
    .max(160)
    .optional()
    .nullable()
    .or(z.literal("")),
  contextSnippet: z.string().trim().max(600).optional().nullable(),
});

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid origin", errorCode: "INVALID_ORIGIN" },
      { status: 403, headers: NO_STORE }
    );
  }

  const user = await getCurrentUser();
  const ip = getClientIp(req);
  const rlKey = user ? `reports:u:${user.id}` : `reports:ip:${ip}`;
  const rl = await checkRateLimitDistributed(rlKey, 8, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: "Too many submissions. Please wait before sending another.",
        errorCode: "RATE_LIMITED",
      },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid report payload.", errorCode: "REPORT_INVALID" },
      { status: 400, headers: NO_STORE }
    );
  }

  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Please provide a clear description (at least 10 characters).",
        errorCode: "REPORT_INVALID",
      },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const { report, duplicate } = await createUserReport({
      submissionType: parsed.data.submissionType,
      category: parsed.data.category,
      subject: parsed.data.subject ?? null,
      feature: parsed.data.feature ?? null,
      pagePath: parsed.data.pagePath ?? null,
      description: parsed.data.description,
      expectedBehavior: parsed.data.expectedBehavior ?? null,
      actualBehavior: parsed.data.actualBehavior ?? null,
      severity: parsed.data.severity ?? null,
      appVersion: parsed.data.appVersion ?? "2.0.0",
      browserInfo: parsed.data.browserInfo ?? null,
      correlationId: parsed.data.correlationId ?? null,
      contactEmail: parsed.data.contactEmail ? parsed.data.contactEmail : null,
      contextSnippet: parsed.data.contextSnippet ?? null,
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
      userName: user?.name ?? null,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent"),
    });

    if (!duplicate) {
      // Non-blocking real-time Admin Bell + Phone Web Push + Optional Resend Email alert
      void notifyAdminsOnUserReport(report).catch(() => {});
    }

    return NextResponse.json(
      {
        ok: true,
        duplicate,
        submissionType: report.submissionType,
        reportCode: report.reportCode,
        status: report.status,
      },
      { status: duplicate ? 200 : 201, headers: NO_STORE }
    );
  } catch (err) {
    await recordAppError({
      route: "POST /api/reports",
      errorCode: "REPORT_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
      userName: user?.name ?? null,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(
      { error: "Unable to submit right now.", errorCode: "REPORT_FAILED" },
      { status: 500, headers: NO_STORE }
    );
  }
}
