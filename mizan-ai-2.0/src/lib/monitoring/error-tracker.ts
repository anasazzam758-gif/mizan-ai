import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { sql as neonSql } from "@/db";
import { logEvent, redactObject } from "@/lib/security/logger";

export interface AppErrorInput {
  route: string;
  errorCode: string;
  message: string;
  statusCode?: number;
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  guestSessionId?: string | null;
  requestId?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export interface RecordedAppError {
  id: string;
  createdAt: string;
  route: string;
  errorCode: string;
  statusCode: number;
  message: string;
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  guestSessionId: string | null;
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown> | null;
}

const DEFAULT_ERROR_LOG_DIR = path.resolve(process.cwd(), "error-logs");
let errorTableEnsured = false;

export function sanitizeErrorMessage(raw: unknown, maxLen = 500): string {
  const str =
    raw instanceof Error
      ? `${raw.name}: ${raw.message}`
      : typeof raw === "string"
      ? raw
      : String(raw ?? "Unknown error");

  const redacted = String(redactObject(str))
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/\s+/g, " ")
    .trim();

  return redacted.slice(0, maxLen) || "Unknown error";
}

function getDateStamp(isoTs: string): string {
  return isoTs.slice(0, 10);
}

export function formatSingleErrorLogBlock(entry: RecordedAppError): string {
  const actor = entry.userEmail
    ? `${entry.userName || "User"} <${entry.userEmail}> (id: ${entry.userId || "n/a"})`
    : entry.userId
    ? `User (${entry.userId})`
    : entry.guestSessionId
    ? `Guest (${entry.guestSessionId})`
    : "Anonymous / Guest";

  const metaStr =
    entry.metadata && Object.keys(entry.metadata).length > 0
      ? `\n  Details   : ${JSON.stringify(entry.metadata)}`
      : "";

  return [
    `[${entry.createdAt}] [${entry.statusCode}] ${entry.route} — ${entry.errorCode}`,
    `  User      : ${actor}`,
    `  RequestID : ${entry.requestId}`,
    `  IP        : ${entry.ipAddress || "unknown"}`,
    `  Message   : ${entry.message}${metaStr}`,
    `------------------------------------------------------------------------`,
  ].join("\n");
}

export function appendErrorToLocalFile(
  entry: RecordedAppError,
  logDir: string = DEFAULT_ERROR_LOG_DIR
): { logFile: string; jsonlFile: string } | null {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const day = getDateStamp(entry.createdAt);
    const logFile = path.join(logDir, `mizan-errors-${day}.log`);
    const jsonlFile = path.join(logDir, `mizan-errors-${day}.jsonl`);

    fs.appendFileSync(logFile, `${formatSingleErrorLogBlock(entry)}\n`, "utf8");
    fs.appendFileSync(jsonlFile, `${JSON.stringify(entry)}\n`, "utf8");
    return { logFile, jsonlFile };
  } catch {
    // Vercel serverless filesystem is read-only — fail silently so DB + console logging continue
    return null;
  }
}

async function ensureErrorLogsTable(): Promise<void> {
  if (errorTableEnsured) return;
  await neonSql`
    CREATE TABLE IF NOT EXISTS mizan_error_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      created_at timestamptz NOT NULL DEFAULT now(),
      route text NOT NULL,
      error_code text NOT NULL,
      status_code integer NOT NULL DEFAULT 500,
      message text NOT NULL,
      user_id text,
      user_email text,
      user_name text,
      guest_session_id text,
      request_id text NOT NULL,
      ip_address text,
      user_agent text,
      metadata jsonb
    )
  `;
  await neonSql`
    CREATE INDEX IF NOT EXISTS mizan_error_logs_created_idx
    ON mizan_error_logs (created_at DESC)
  `;
  errorTableEnsured = true;
}

/**
 * Records an application error safely without exposing secrets or crashing the caller.
 * - Always logs structured JSON to console.
 * - Appends to daily local file `error-logs/mizan-errors-YYYY-MM-DD.log` when running locally.
 * - Persists to `mizan_error_logs` in Neon PostgreSQL so Vercel Production errors are never lost after 30 minutes.
 */
export async function recordAppError(input: AppErrorInput): Promise<RecordedAppError> {
  const nowIso = new Date().toISOString();
  const safeMeta = input.metadata
    ? (redactObject(input.metadata) as Record<string, unknown>)
    : null;

  const entry: RecordedAppError = {
    id: randomUUID(),
    createdAt: nowIso,
    route: input.route.slice(0, 120),
    errorCode: input.errorCode.slice(0, 80),
    statusCode: Number.isFinite(input.statusCode) ? Number(input.statusCode) : 500,
    message: sanitizeErrorMessage(input.message, 500),
    userId: input.userId ? String(input.userId).slice(0, 80) : null,
    userEmail: input.userEmail ? String(input.userEmail).slice(0, 160) : null,
    userName: input.userName ? String(input.userName).slice(0, 120) : null,
    guestSessionId: input.guestSessionId ? String(input.guestSessionId).slice(0, 80) : null,
    requestId: (input.requestId || randomUUID()).slice(0, 80),
    ipAddress: input.ipAddress ? String(input.ipAddress).slice(0, 80) : null,
    userAgent: input.userAgent ? String(input.userAgent).slice(0, 240) : null,
    metadata: safeMeta,
  };

  // 1. Always emit structured console log
  logEvent("error", "app_error_recorded", {
    requestId: entry.requestId,
    route: entry.route,
    errorCode: entry.errorCode,
    statusCode: entry.statusCode,
    userId: entry.userId,
    message: entry.message,
  });

  // Skip disk/DB side effects during Vitest unless explicitly invoked through dedicated helpers
  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") {
    return entry;
  }

  // 2. Local daily log file (next to the project on local dev/server)
  if (process.env.VERCEL !== "1") {
    appendErrorToLocalFile(entry);
  }

  // 3. Persistent Neon PostgreSQL log (works on Vercel Production & Staging)
  if (process.env.DATABASE_URL) {
    try {
      await ensureErrorLogsTable();
      await neonSql`
        INSERT INTO mizan_error_logs (
          id, created_at, route, error_code, status_code, message,
          user_id, user_email, user_name, guest_session_id,
          request_id, ip_address, user_agent, metadata
        ) VALUES (
          ${entry.id}::uuid,
          ${entry.createdAt}::timestamptz,
          ${entry.route},
          ${entry.errorCode},
          ${entry.statusCode},
          ${entry.message},
          ${entry.userId},
          ${entry.userEmail},
          ${entry.userName},
          ${entry.guestSessionId},
          ${entry.requestId},
          ${entry.ipAddress},
          ${entry.userAgent},
          ${entry.metadata ? JSON.stringify(entry.metadata) : null}::jsonb
        )
      `;
    } catch {
      // Never cascade logging failures back into user-facing API routes
    }
  }

  return entry;
}

export async function readRecentAppErrors(options?: {
  days?: number;
  limit?: number;
  route?: string;
}): Promise<RecordedAppError[]> {
  const days = Math.min(90, Math.max(1, Math.floor(options?.days ?? 7)));
  const limit = Math.min(500, Math.max(1, Math.floor(options?.limit ?? 100)));
  const routeFilter = options?.route?.trim() || null;

  if (!process.env.DATABASE_URL) {
    return [];
  }

  try {
    await ensureErrorLogsTable();
    const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const rows = routeFilter
      ? await neonSql`
          SELECT id, created_at, route, error_code, status_code, message,
                 user_id, user_email, user_name, guest_session_id,
                 request_id, ip_address, user_agent, metadata
          FROM mizan_error_logs
          WHERE created_at >= ${sinceIso}::timestamptz
            AND route = ${routeFilter}
          ORDER BY created_at DESC
          LIMIT ${limit}
        `
      : await neonSql`
          SELECT id, created_at, route, error_code, status_code, message,
                 user_id, user_email, user_name, guest_session_id,
                 request_id, ip_address, user_agent, metadata
          FROM mizan_error_logs
          WHERE created_at >= ${sinceIso}::timestamptz
          ORDER BY created_at DESC
          LIMIT ${limit}
        `;

    return (rows as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      createdAt:
        r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      route: String(r.route),
      errorCode: String(r.error_code),
      statusCode: Number(r.status_code || 500),
      message: String(r.message),
      userId: r.user_id ? String(r.user_id) : null,
      userEmail: r.user_email ? String(r.user_email) : null,
      userName: r.user_name ? String(r.user_name) : null,
      guestSessionId: r.guest_session_id ? String(r.guest_session_id) : null,
      requestId: String(r.request_id),
      ipAddress: r.ip_address ? String(r.ip_address) : null,
      userAgent: r.user_agent ? String(r.user_agent) : null,
      metadata:
        r.metadata && typeof r.metadata === "object"
          ? (r.metadata as Record<string, unknown>)
          : null,
    }));
  } catch {
    return [];
  }
}

export function formatErrorsAsTextReport(entries: RecordedAppError[], days: number): string {
  const generatedAt = new Date().toISOString();
  const header = [
    `========================================================================`,
    `MIZAN AI 2.0 — Daily User Error Report (تقرير أخطاء المستخدمين اليومي)`,
    `Generated At : ${generatedAt}`,
    `Window       : Last ${days} day(s)`,
    `Total Errors : ${entries.length}`,
    `========================================================================`,
    ``,
  ].join("\n");

  if (entries.length === 0) {
    return `${header}No application errors recorded in the selected window.\n`;
  }

  return `${header}${entries.map(formatSingleErrorLogBlock).join("\n")}\n`;
}
