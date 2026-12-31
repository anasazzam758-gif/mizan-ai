import { sql as neonSql } from "@/db";
import { getEnvClean } from "@/lib/security/env";
import { logEvent } from "@/lib/security/logger";
import {
  deliverPushForNotification,
  ensureNotificationTables,
} from "@/lib/notifications/notification-store";
import { getVapidConfig } from "@/lib/notifications/web-push";
import type { RecordedUserReport } from "./user-reports";

export interface AdminAlertResult {
  adminsNotified: number;
  pushSent: number;
  emailSent: boolean;
  emailSkippedReason?: string;
}

function buildReportAlertCopy(report: RecordedUserReport): {
  titleAr: string;
  bodyAr: string;
  titleEn: string;
  bodyEn: string;
  badge: string;
} {
  const actor = report.userName || report.userEmail || "زائر";
  const shortDesc = report.description.slice(0, 120);

  if (report.submissionType === "error_report") {
    return {
      badge: "🚨",
      titleAr: `🚨 بلاغ مشكلة جديد (${report.reportCode})`,
      bodyAr: `أبلغ ${actor} عن مشكلة (${report.category}): ${shortDesc}`,
      titleEn: `🚨 New Problem Report (${report.reportCode})`,
      bodyEn: `${actor} reported an issue (${report.category}): ${shortDesc}`,
    };
  }

  if (report.category === "positive_experience") {
    return {
      badge: "💚",
      titleAr: `💚 رأي إيجابي جديد (${report.reportCode})`,
      bodyAr: `أشاد ${actor} بميزانك: ${shortDesc}`,
      titleEn: `💚 Positive Feedback (${report.reportCode})`,
      bodyEn: `${actor} shared praise: ${shortDesc}`,
    };
  }

  return {
    badge: "💬",
    titleAr: `💬 ملاحظة / اقتراح جديد (${report.reportCode})`,
    bodyAr: `أرسل ${actor} (${report.category}): ${shortDesc}`,
    titleEn: `💬 New Feedback (${report.reportCode})`,
    bodyEn: `${actor} submitted (${report.category}): ${shortDesc}`,
  };
}

/**
 * Optional transactional email alert via Resend REST API (0 external dependencies).
 * Requires RESEND_API_KEY and ADMIN_ALERT_EMAIL in environment variables.
 */
async function sendAdminEmailAlert(
  report: RecordedUserReport,
  copy: ReturnType<typeof buildReportAlertCopy>,
  fetchFn: typeof fetch = fetch
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = getEnvClean("RESEND_API_KEY");
  const toEmail = getEnvClean("ADMIN_ALERT_EMAIL");
  const fromEmail = getEnvClean("RESEND_FROM_EMAIL") || "Mizanak Alerts <onboarding@resend.dev>";

  if (!apiKey || !toEmail) {
    return { sent: false, reason: "email_not_configured" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const appOrigin = getEnvClean("NEXT_PUBLIC_APP_URL") || "https://mizan-ai-2-0.vercel.app";
    const textBody = [
      `${copy.titleAr}`,
      `Type: ${report.submissionType} | Category: ${report.category} | Severity: ${report.severity}`,
      `User: ${report.userName || "Guest"} (${report.userEmail || report.contactEmail || "n/a"})`,
      `Page: ${report.pagePath || "/"}`,
      "",
      `Description:`,
      report.description,
      "",
      `Review in Admin Dashboard: ${appOrigin.replace(/\/+$/, "")}/admin`,
    ].join("\n");

    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: copy.titleAr,
        text: textBody,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      return { sent: true };
    }
    logEvent("warn", "admin_email_alert_failed", { status: res.status, reportCode: report.reportCode });
    return { sent: false, reason: `http_${res.status}` };
  } catch {
    clearTimeout(timer);
    return { sent: false, reason: "network_error" };
  }
}

/**
 * Fires real-time notifications to ALL ADMIN / SUPER_ADMIN accounts when a user submits
 * a bug report, feedback, praise, or contact message:
 * 1) In-App Bell notification (links straight to /admin)
 * 2) Live Web Push notification to any admin device with Push enabled
 * 3) Optional Email alert via Resend API when RESEND_API_KEY + ADMIN_ALERT_EMAIL are set
 */
export async function notifyAdminsOnUserReport(
  report: RecordedUserReport,
  options?: { fetchFn?: typeof fetch }
): Promise<AdminAlertResult> {
  const copy = buildReportAlertCopy(report);
  let adminsNotified = 0;
  let pushSent = 0;

  try {
    await ensureNotificationTables();
    const adminRows = (await neonSql`
      SELECT u.id, COALESCE(p.language, 'ar') AS language
      FROM mizan_users u
      LEFT JOIN mizan_notification_preferences p ON p.user_id = u.id
      WHERE upper(COALESCE(u.role, 'USER')) IN ('ADMIN', 'SUPER_ADMIN')
      LIMIT 20
    `) as Record<string, unknown>[];

    const vapidReady = getVapidConfig().configured;
    const dedupeKey = `account_system:admin_report:${report.reportCode}`;

    for (const row of adminRows) {
      const adminId = String(row.id);
      const lang = row.language === "en" ? "en" : "ar";
      const title = lang === "en" ? copy.titleEn : copy.titleAr;
      const body = lang === "en" ? copy.bodyEn : copy.bodyAr;

      const inserted = (await neonSql`
        INSERT INTO mizan_notifications (
          user_id, category, priority, title, body, action_url, dedupe_key, reason_code, ai_generated
        ) VALUES (
          ${adminId}::uuid, 'account_system', 'high', ${title}, ${body}, '/admin', ${dedupeKey}, 'admin_new_report', false
        )
        ON CONFLICT (user_id, dedupe_key) DO NOTHING
        RETURNING id, user_id, category, priority, title, body, action_url, dedupe_key, reason_code, ai_generated, read_at, clicked_at, created_at
      `) as Record<string, unknown>[];

      if (inserted[0]) {
        adminsNotified++;
        const notifId = String(inserted[0].id);
        await neonSql`
          INSERT INTO mizan_notification_deliveries (
            notification_id, user_id, channel, status, http_status, attempts
          ) VALUES (
            ${notifId}::uuid, ${adminId}::uuid, 'in_app', 'delivered', 200, 1
          )
        `.catch(() => {});

        if (vapidReady) {
          const delivered = await deliverPushForNotification(
            {
              id: notifId,
              userId: adminId,
              category: "account_system",
              priority: "high",
              title,
              body,
              actionUrl: "/admin",
              dedupeKey,
              reasonCode: "admin_new_report",
              aiGenerated: false,
              readAt: null,
              clickedAt: null,
              createdAt: new Date().toISOString(),
            },
            body,
            lang
          ).catch(() => 0);
          pushSent += delivered;
        }
      }
    }
  } catch (err) {
    logEvent("warn", "admin_bell_push_alert_error", {
      reportCode: report.reportCode,
      reason: err instanceof Error ? err.message : "unknown",
    });
  }

  const emailRes = await sendAdminEmailAlert(report, copy, options?.fetchFn);

  return {
    adminsNotified,
    pushSent,
    emailSent: emailRes.sent,
    emailSkippedReason: emailRes.reason,
  };
}
