import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { neon } from "@neondatabase/serverless";
import {
  formatErrorsAsTextReport,
  type RecordedAppError,
} from "../src/lib/monitoring/error-tracker";

const args = process.argv.slice(2);
const useStaging = args.includes("--staging");
const daysArg = args.find((a) => a.startsWith("--days="));
const days = Math.min(90, Math.max(1, Number(daysArg?.split("=")[1] ?? 7) || 7));

const envFile = useStaging ? ".env.staging.local" : ".env.local";
const envPath = path.resolve(process.cwd(), envFile);
if (fs.existsSync(envPath)) {
  config({ path: envPath, override: true });
} else {
  console.error(`Environment file not found: ${envFile}`);
  process.exit(1);
}

const rawUrl = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
if (!rawUrl) {
  console.error(`DATABASE_URL is missing in ${envFile}`);
  process.exit(1);
}

async function main() {
  const sql = neon(rawUrl);
  const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const tableCheck = (await sql`
    SELECT to_regclass('public.mizan_error_logs') AS tbl
  `) as { tbl: string | null }[];

  let entries: RecordedAppError[] = [];
  if (tableCheck[0]?.tbl) {
    const rows = (await sql`
      SELECT id, created_at, route, error_code, status_code, message,
             user_id, user_email, user_name, guest_session_id,
             request_id, ip_address, user_agent, metadata
      FROM mizan_error_logs
      WHERE created_at >= ${sinceIso}::timestamptz
      ORDER BY created_at DESC
      LIMIT 300
    `) as Record<string, unknown>[];

    entries = rows.map((r) => ({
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
  }

  const outDir = path.resolve(process.cwd(), "error-logs");
  fs.mkdirSync(outDir, { recursive: true });
  const today = new Date().toISOString().slice(0, 10);
  const envTag = useStaging ? "staging" : "production";
  const outFile = path.join(outDir, `daily-errors-${envTag}-${today}.txt`);
  let report = formatErrorsAsTextReport(entries, days);

  // Also include user-submitted bug reports if mizan_user_reports exists
  const repCheck = (await sql`
    SELECT to_regclass('public.mizan_user_reports') AS tbl
  `) as { tbl: string | null }[];
  let reportsCount = 0;
  if (repCheck[0]?.tbl) {
    const repRows = (await sql`
      SELECT report_code, created_at, status, category, page_path, description, user_name, user_email
      FROM mizan_user_reports
      WHERE created_at >= ${sinceIso}::timestamptz
      ORDER BY created_at DESC
      LIMIT 200
    `) as Record<string, unknown>[];
    reportsCount = repRows.length;
    if (repRows.length > 0) {
      const repBlocks = repRows.map((r) => {
        const ts = r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at);
        const actor = r.user_email ? `${r.user_name || "User"} <${r.user_email}>` : "Guest";
        return [
          `[${ts}] [${String(r.status).toUpperCase()}] ${String(r.report_code)} (${String(r.category)})`,
          `  User  : ${actor}`,
          `  Page  : ${r.page_path ? String(r.page_path) : "n/a"}`,
          `  Issue : ${String(r.description)}`,
          `------------------------------------------------------------------------`,
        ].join("\n");
      });
      report += `\n========================================================================\nUSER-SUBMITTED BUG REPORTS (بلاغات المستخدمين): ${repRows.length}\n========================================================================\n${repBlocks.join("\n")}\n`;
    }
  }

  fs.writeFileSync(outFile, report, "utf8");

  console.log(
    `Saved ${entries.length} system error(s) & ${reportsCount} user report(s) from ${envTag} (last ${days}d) -> ${outFile}`
  );
}

main().catch((err) => {
  console.error("Failed to pull error logs:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
