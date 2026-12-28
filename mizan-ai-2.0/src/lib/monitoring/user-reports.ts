import { randomBytes, createHash } from "node:crypto";
import { sql as neonSql } from "@/db";
import { sanitizeErrorMessage } from "@/lib/monitoring/error-tracker";
import { logEvent } from "@/lib/security/logger";

export const SUBMISSION_TYPES = ["feedback", "contact", "error_report"] as const;
export type SubmissionType = (typeof SUBMISSION_TYPES)[number];

export const FEEDBACK_CATEGORIES = [
  "general_feedback",
  "something_missing",
  "improvement",
  "something_incorrect",
  "feature_suggestion",
  "positive_experience",
  "other",
] as const;

export const CONTACT_CATEGORIES = [
  "general_inquiry",
  "partnership",
  "data_question",
  "support",
  "other",
] as const;

export const ERROR_REPORT_CATEGORIES = [
  "application_error",
  "auth_error",
  "ai_assistant_error",
  "nutrition_calculation",
  "meal_logging",
  "database_api_error",
  "ui_ux_issue",
  "performance_issue",
  // Legacy aliases kept for full backward compatibility
  "ai_wrong_answer",
  "food_data_error",
  "calculation_bug",
  "ui_broken_button",
  "auth_problem",
  "other",
] as const;

export const REPORT_CATEGORIES = [
  "application_error",
  "auth_error",
  "ai_assistant_error",
  "nutrition_calculation",
  "meal_logging",
  "database_api_error",
  "ui_ux_issue",
  "performance_issue",
  "ai_wrong_answer",
  "food_data_error",
  "calculation_bug",
  "ui_broken_button",
  "auth_problem",
  "general_feedback",
  "something_missing",
  "improvement",
  "something_incorrect",
  "feature_suggestion",
  "positive_experience",
  "general_inquiry",
  "partnership",
  "data_question",
  "support",
  "other",
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_STATUSES = [
  // Error incident statuses (backward-compatible)
  "open",
  "investigating",
  "resolved",
  "dismissed",
  // Feedback & contact statuses
  "new",
  "in_review",
  "archived",
] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type ReportSeverity = (typeof REPORT_SEVERITIES)[number];

export const IMPROVEMENT_TASKS = [
  "none",
  "pending_review",
  "approved_food_update",
  "approved_prompt_eval",
  "rejected",
] as const;
export type ImprovementTask = (typeof IMPROVEMENT_TASKS)[number];

const AI_DATA_QUALITY_CATEGORIES = new Set<string>([
  "ai_assistant_error",
  "ai_wrong_answer",
  "nutrition_calculation",
  "calculation_bug",
  "food_data_error",
  "something_missing",
  "something_incorrect",
]);

export interface UserReportInput {
  submissionType?: SubmissionType;
  category: ReportCategory;
  subject?: string | null;
  feature?: string | null;
  pagePath?: string | null;
  description: string;
  expectedBehavior?: string | null;
  actualBehavior?: string | null;
  severity?: ReportSeverity | null;
  appVersion?: string | null;
  browserInfo?: string | null;
  correlationId?: string | null;
  contactEmail?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  contextSnippet?: string | null;
}

export interface RecordedUserReport {
  id: string;
  reportCode: string;
  createdAt: string;
  submissionType: SubmissionType;
  status: ReportStatus;
  severity: ReportSeverity;
  category: ReportCategory;
  subject: string | null;
  feature: string | null;
  pagePath: string | null;
  description: string;
  expectedBehavior: string | null;
  actualBehavior: string | null;
  appVersion: string | null;
  browserInfo: string | null;
  correlationId: string | null;
  contactEmail: string | null;
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  contextSnippet: string | null;
  adminNote: string | null;
  aiQualityCandidate: boolean;
  improvementTask: ImprovementTask;
  similarCount: number;
  affectedUsersCount: number;
}

let reportsTableEnsured = false;

export function generateReportCode(
  now: Date = new Date(),
  submissionType: SubmissionType = "error_report"
): string {
  const prefix =
    submissionType === "feedback"
      ? "FDB"
      : submissionType === "contact"
      ? "CNT"
      : "REP";
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = randomBytes(2).toString("hex").toUpperCase();
  return `${prefix}-${datePart}-${randPart}`;
}

export function sanitizePagePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Strip origin and query params so no OAuth codes/tokens in URLs are ever stored
  const pathOnly = trimmed.replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/)[0];
  if (!pathOnly.startsWith("/")) return null;
  return pathOnly.slice(0, 120);
}

export function sanitizeBrowserInfo(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, 180);
  return cleaned || null;
}

export function computeReportFingerprint(
  actorKey: string,
  submissionType: string,
  category: string,
  description: string
): string {
  return createHash("sha256")
    .update(`${actorKey}|${submissionType}|${category}|${description.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 32);
}

export function computeGroupKey(
  submissionType: string,
  category: string,
  pagePath: string | null
): string {
  return `${submissionType}:${category}:${pagePath || "/"}`;
}

async function ensureUserReportsTable(): Promise<void> {
  if (reportsTableEnsured) return;
  await neonSql`
    CREATE TABLE IF NOT EXISTS mizan_user_reports (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      report_code text NOT NULL UNIQUE,
      created_at timestamptz NOT NULL DEFAULT now(),
      submission_type text NOT NULL DEFAULT 'error_report',
      status text NOT NULL DEFAULT 'open',
      severity text NOT NULL DEFAULT 'medium',
      category text NOT NULL,
      subject text,
      feature text,
      page_path text,
      description text NOT NULL,
      expected_behavior text,
      actual_behavior text,
      app_version text,
      browser_info text,
      correlation_id text,
      contact_email text,
      context_snippet text,
      user_id text,
      user_email text,
      user_name text,
      ip_address text,
      user_agent text,
      fingerprint text NOT NULL,
      group_key text,
      admin_note text,
      ai_quality_candidate boolean NOT NULL DEFAULT false,
      improvement_task text NOT NULL DEFAULT 'none'
    )
  `;
  // Safe additive columns for any existing mizan_user_reports table created before this upgrade
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS submission_type text NOT NULL DEFAULT 'error_report'`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS severity text NOT NULL DEFAULT 'medium'`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS subject text`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS expected_behavior text`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS actual_behavior text`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS app_version text`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS browser_info text`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS correlation_id text`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS contact_email text`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS group_key text`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS ai_quality_candidate boolean NOT NULL DEFAULT false`;
  await neonSql`ALTER TABLE mizan_user_reports ADD COLUMN IF NOT EXISTS improvement_task text NOT NULL DEFAULT 'none'`;

  await neonSql`
    CREATE INDEX IF NOT EXISTS mizan_user_reports_created_idx
    ON mizan_user_reports (created_at DESC)
  `;
  await neonSql`
    CREATE INDEX IF NOT EXISTS mizan_user_reports_fp_idx
    ON mizan_user_reports (fingerprint, created_at DESC)
  `;
  await neonSql`
    CREATE INDEX IF NOT EXISTS mizan_user_reports_type_status_idx
    ON mizan_user_reports (submission_type, status, created_at DESC)
  `;
  reportsTableEnsured = true;
}

export async function createUserReport(
  input: UserReportInput
): Promise<{ report: RecordedUserReport; duplicate: boolean }> {
  const now = new Date();
  const submissionType: SubmissionType = input.submissionType || "error_report";
  const defaultStatus: ReportStatus =
    submissionType === "error_report" ? "open" : "new";
  const severity: ReportSeverity =
    input.severity ||
    (input.category === "auth_error" || input.category === "database_api_error"
      ? "high"
      : submissionType === "error_report"
      ? "medium"
      : "low");

  const safeSubject = input.subject ? sanitizeErrorMessage(input.subject, 160) : null;
  const safeDescription = sanitizeErrorMessage(input.description, 1500);
  const safeExpected = input.expectedBehavior
    ? sanitizeErrorMessage(input.expectedBehavior, 600)
    : null;
  const safeActual = input.actualBehavior
    ? sanitizeErrorMessage(input.actualBehavior, 600)
    : null;
  const safeFeature = input.feature ? sanitizeErrorMessage(input.feature, 80) : null;
  const safePagePath = sanitizePagePath(input.pagePath);
  const safeAppVersion = input.appVersion
    ? sanitizeErrorMessage(input.appVersion, 32)
    : "2.0.0";
  const safeBrowserInfo = sanitizeBrowserInfo(input.browserInfo || input.userAgent);
  const safeCorrelationId = input.correlationId
    ? sanitizeErrorMessage(input.correlationId, 80)
    : null;
  const safeContactEmail = input.contactEmail
    ? String(input.contactEmail).trim().toLowerCase().slice(0, 160)
    : null;
  const safeContext = input.contextSnippet
    ? sanitizeErrorMessage(input.contextSnippet, 600)
    : null;

  const actorKey = input.userId || input.ipAddress || "anon";
  const fingerprint = computeReportFingerprint(
    actorKey,
    submissionType,
    input.category,
    `${safeSubject || ""}|${safeDescription}`
  );
  const groupKey = computeGroupKey(submissionType, input.category, safePagePath);
  const reportCode = generateReportCode(now, submissionType);
  const aiQualityCandidate = AI_DATA_QUALITY_CATEGORIES.has(input.category);
  const improvementTask: ImprovementTask = aiQualityCandidate ? "pending_review" : "none";

  if (process.env.VITEST === "true" || !process.env.DATABASE_URL) {
    return {
      duplicate: false,
      report: {
        id: "local-test-id",
        reportCode,
        createdAt: now.toISOString(),
        submissionType,
        status: defaultStatus,
        severity,
        category: input.category,
        subject: safeSubject,
        feature: safeFeature,
        pagePath: safePagePath,
        description: safeDescription,
        expectedBehavior: safeExpected,
        actualBehavior: safeActual,
        appVersion: safeAppVersion,
        browserInfo: safeBrowserInfo,
        correlationId: safeCorrelationId,
        contactEmail: safeContactEmail,
        userId: input.userId ?? null,
        userEmail: input.userEmail ?? null,
        userName: input.userName ?? null,
        contextSnippet: safeContext,
        adminNote: null,
        aiQualityCandidate,
        improvementTask,
        similarCount: 1,
        affectedUsersCount: 1,
      },
    };
  }

  await ensureUserReportsTable();

  // Duplicate spam suppression within 10 minutes
  const tenMinAgo = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const existing = (await neonSql`
    SELECT *
    FROM mizan_user_reports
    WHERE fingerprint = ${fingerprint}
      AND created_at >= ${tenMinAgo}::timestamptz
    ORDER BY created_at DESC
    LIMIT 1
  `) as Record<string, unknown>[];

  if (existing[0]) {
    return { duplicate: true, report: mapReportRow(existing[0]) };
  }

  const inserted = (await neonSql`
    INSERT INTO mizan_user_reports (
      report_code, submission_type, status, severity, category, subject, feature, page_path,
      description, expected_behavior, actual_behavior, app_version, browser_info,
      correlation_id, contact_email, context_snippet, user_id, user_email, user_name,
      ip_address, user_agent, fingerprint, group_key, ai_quality_candidate, improvement_task
    ) VALUES (
      ${reportCode},
      ${submissionType},
      ${defaultStatus},
      ${severity},
      ${input.category},
      ${safeSubject},
      ${safeFeature},
      ${safePagePath},
      ${safeDescription},
      ${safeExpected},
      ${safeActual},
      ${safeAppVersion},
      ${safeBrowserInfo},
      ${safeCorrelationId},
      ${safeContactEmail},
      ${safeContext},
      ${input.userId ? String(input.userId).slice(0, 80) : null},
      ${input.userEmail ? String(input.userEmail).slice(0, 160) : null},
      ${input.userName ? String(input.userName).slice(0, 120) : null},
      ${input.ipAddress ? String(input.ipAddress).slice(0, 80) : null},
      ${input.userAgent ? String(input.userAgent).slice(0, 240) : null},
      ${fingerprint},
      ${groupKey},
      ${aiQualityCandidate},
      ${improvementTask}
    )
    RETURNING *
  `) as Record<string, unknown>[];

  logEvent("info", "user_submission_created", {
    reportCode,
    submissionType,
    category: input.category,
    pagePath: safePagePath,
    aiQualityCandidate,
    userId: input.userId ?? null,
  });

  return { duplicate: false, report: mapReportRow(inserted[0]) };
}

export async function readRecentUserReports(options?: {
  days?: number;
  limit?: number;
  submissionType?: SubmissionType | "feedback_and_contact";
  status?: ReportStatus;
  severity?: ReportSeverity;
  category?: string;
  search?: string;
}): Promise<RecordedUserReport[]> {
  if (!process.env.DATABASE_URL) return [];
  const days = Math.min(90, Math.max(1, Math.floor(options?.days ?? 30)));
  const limit = Math.min(300, Math.max(1, Math.floor(options?.limit ?? 100)));

  try {
    await ensureUserReportsTable();
    const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const rows = (await neonSql`
      SELECT *
      FROM mizan_user_reports
      WHERE created_at >= ${sinceIso}::timestamptz
      ORDER BY created_at DESC
      LIMIT 500
    `) as Record<string, unknown>[];

    // Compute recurring group counts & distinct affected users across window
    const groupCounts = new Map<string, number>();
    const groupActors = new Map<string, Set<string>>();
    for (const r of rows) {
      const gk =
        (r.group_key ? String(r.group_key) : null) ||
        computeGroupKey(
          String(r.submission_type || "error_report"),
          String(r.category || "other"),
          r.page_path ? String(r.page_path) : null
        );
      groupCounts.set(gk, (groupCounts.get(gk) || 0) + 1);
      if (!groupActors.has(gk)) groupActors.set(gk, new Set());
      const actor = String(r.user_id || r.user_email || r.ip_address || r.id);
      groupActors.get(gk)!.add(actor);
    }

    const searchLower = options?.search?.trim().toLowerCase() || "";

    const mapped = rows
      .map((r) => {
        const gk =
          (r.group_key ? String(r.group_key) : null) ||
          computeGroupKey(
            String(r.submission_type || "error_report"),
            String(r.category || "other"),
            r.page_path ? String(r.page_path) : null
          );
        return mapReportRow(r, groupCounts.get(gk) || 1, groupActors.get(gk)?.size || 1);
      })
      .filter((item) => {
        if (options?.submissionType === "feedback_and_contact") {
          if (item.submissionType !== "feedback" && item.submissionType !== "contact") return false;
        } else if (options?.submissionType && item.submissionType !== options.submissionType) {
          return false;
        }
        if (options?.status && item.status !== options.status) return false;
        if (options?.severity && item.severity !== options.severity) return false;
        if (options?.category && item.category !== options.category) return false;
        if (searchLower) {
          const hay = [
            item.reportCode,
            item.subject || "",
            item.description,
            item.category,
            item.pagePath || "",
            item.userEmail || "",
            item.userName || "",
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      });

    return mapped.slice(0, limit);
  } catch {
    return [];
  }
}

export async function updateUserReportStatus(
  id: string,
  status: ReportStatus,
  adminNote?: string | null,
  options?: { severity?: ReportSeverity; improvementTask?: ImprovementTask }
): Promise<RecordedUserReport | null> {
  if (!process.env.DATABASE_URL) return null;
  await ensureUserReportsTable();
  const safeNote =
    adminNote !== undefined && adminNote !== null
      ? sanitizeErrorMessage(adminNote, 600)
      : null;
  const nextSeverity = options?.severity ?? null;
  const nextTask = options?.improvementTask ?? null;

  const rows = (await neonSql`
    UPDATE mizan_user_reports
    SET status = ${status},
        admin_note = COALESCE(${safeNote}, admin_note),
        severity = COALESCE(${nextSeverity}, severity),
        improvement_task = COALESCE(${nextTask}, improvement_task)
    WHERE id = ${id}::uuid
    RETURNING *
  `) as Record<string, unknown>[];

  return rows[0] ? mapReportRow(rows[0]) : null;
}

function mapReportRow(
  r: Record<string, unknown>,
  similarCount = 1,
  affectedUsersCount = 1
): RecordedUserReport {
  const submissionType = (
    SUBMISSION_TYPES.includes(r.submission_type as SubmissionType)
      ? r.submission_type
      : "error_report"
  ) as SubmissionType;

  return {
    id: String(r.id),
    reportCode: String(r.report_code),
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    submissionType,
    status: (REPORT_STATUSES.includes(r.status as ReportStatus)
      ? r.status
      : "open") as ReportStatus,
    severity: (REPORT_SEVERITIES.includes(r.severity as ReportSeverity)
      ? r.severity
      : "medium") as ReportSeverity,
    category: (REPORT_CATEGORIES.includes(r.category as ReportCategory)
      ? r.category
      : "other") as ReportCategory,
    subject: r.subject ? String(r.subject) : null,
    feature: r.feature ? String(r.feature) : null,
    pagePath: r.page_path ? String(r.page_path) : null,
    description: String(r.description),
    expectedBehavior: r.expected_behavior ? String(r.expected_behavior) : null,
    actualBehavior: r.actual_behavior ? String(r.actual_behavior) : null,
    appVersion: r.app_version ? String(r.app_version) : "2.0.0",
    browserInfo: r.browser_info ? String(r.browser_info) : null,
    correlationId: r.correlation_id ? String(r.correlation_id) : null,
    contactEmail: r.contact_email ? String(r.contact_email) : null,
    contextSnippet: r.context_snippet ? String(r.context_snippet) : null,
    userId: r.user_id ? String(r.user_id) : null,
    userEmail: r.user_email ? String(r.user_email) : null,
    userName: r.user_name ? String(r.user_name) : null,
    adminNote: r.admin_note ? String(r.admin_note) : null,
    aiQualityCandidate: Boolean(r.ai_quality_candidate),
    improvementTask: (IMPROVEMENT_TASKS.includes(r.improvement_task as ImprovementTask)
      ? r.improvement_task
      : "none") as ImprovementTask,
    similarCount,
    affectedUsersCount,
  };
}
