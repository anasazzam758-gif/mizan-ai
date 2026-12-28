import { describe, it, expect, vi } from "vitest";
import {
  generateReportCode,
  sanitizePagePath,
  sanitizeBrowserInfo,
  createUserReport,
  FEEDBACK_CATEGORIES,
  CONTACT_CATEGORIES,
  ERROR_REPORT_CATEGORIES,
} from "@/lib/monitoring/user-reports";

describe("Feedback, Contact, Error Reporting & Controlled AI Improvement Workflow", () => {
  it("generates distinct traceable reference codes for feedback (FDB), contact (CNT), and error reports (REP)", () => {
    expect(generateReportCode(new Date(), "feedback")).toMatch(/^FDB-\d{8}-[A-F0-9]{4}$/);
    expect(generateReportCode(new Date(), "contact")).toMatch(/^CNT-\d{8}-[A-F0-9]{4}$/);
    expect(generateReportCode(new Date(), "error_report")).toMatch(/^REP-\d{8}-[A-F0-9]{4}$/);
  });

  it("supports all required feedback, contact, and technical error categories", () => {
    expect(FEEDBACK_CATEGORIES).toContain("general_feedback");
    expect(FEEDBACK_CATEGORIES).toContain("something_missing");
    expect(FEEDBACK_CATEGORIES).toContain("improvement");
    expect(FEEDBACK_CATEGORIES).toContain("something_incorrect");
    expect(FEEDBACK_CATEGORIES).toContain("feature_suggestion");
    expect(FEEDBACK_CATEGORIES).toContain("positive_experience");

    expect(CONTACT_CATEGORIES).toContain("general_inquiry");
    expect(CONTACT_CATEGORIES).toContain("support");

    expect(ERROR_REPORT_CATEGORIES).toContain("application_error");
    expect(ERROR_REPORT_CATEGORIES).toContain("auth_error");
    expect(ERROR_REPORT_CATEGORIES).toContain("ai_assistant_error");
    expect(ERROR_REPORT_CATEGORIES).toContain("nutrition_calculation");
    expect(ERROR_REPORT_CATEGORIES).toContain("meal_logging");
    expect(ERROR_REPORT_CATEGORIES).toContain("database_api_error");
    expect(ERROR_REPORT_CATEGORIES).toContain("ui_ux_issue");
    expect(ERROR_REPORT_CATEGORIES).toContain("performance_issue");
  });

  it("strips sensitive query parameters/secrets and flags AI/food reports for controlled admin review (never auto-applied)", async () => {
    expect(sanitizePagePath("https://mizan-ai-2-0.vercel.app/foods?code=secret&token=abc")).toBe("/foods");
    expect(sanitizeBrowserInfo("Chrome / Windows (Desktop)\r\nInjected")).toBe("Chrome / Windows (Desktop) Injected");

    const fb = await createUserReport({
      submissionType: "feedback",
      category: "something_missing",
      subject: "Missing traditional camp dish",
      description: "Please add Palestinian Maftoul with postgresql://user:pass@host redacted check",
      pagePath: "/foods?q=maftoul",
    });
    expect(fb.report.submissionType).toBe("feedback");
    expect(fb.report.status).toBe("new");
    expect(fb.report.aiQualityCandidate).toBe(true);
    expect(fb.report.improvementTask).toBe("pending_review");
    expect(fb.report.description).not.toContain("user:pass@host");
    expect(fb.report.description).toContain("[REDACTED_DB_URL]");

    const contact = await createUserReport({
      submissionType: "contact",
      category: "general_inquiry",
      subject: "Nutrition collaboration",
      description: "We would love to collaborate on documenting regional dishes.",
      contactEmail: "partner@example.com",
    });
    expect(contact.report.submissionType).toBe("contact");
    expect(contact.report.reportCode).toMatch(/^CNT-/);
    expect(contact.report.aiQualityCandidate).toBe(false);
    expect(contact.report.improvementTask).toBe("none");

    const errRep = await createUserReport({
      submissionType: "error_report",
      category: "ai_assistant_error",
      feature: "AI Chat",
      description: "Assistant returned wrong calories for dish.",
      expectedBehavior: "Should ask clarifying questions first.",
      actualBehavior: "Guessed without asking.",
      appVersion: "2.0.0",
      browserInfo: "Chrome / Android (Mobile)",
    });
    expect(errRep.report.submissionType).toBe("error_report");
    expect(errRep.report.status).toBe("open");
    expect(errRep.report.aiQualityCandidate).toBe(true);
    expect(errRep.report.expectedBehavior).toContain("clarifying");
  });

  it("validates POST /api/reports for feedback, contact, and error_report while blocking non-admins on PATCH /api/admin/reports", async () => {
    const sessionMod = await import("@/lib/auth/session");
    const spy = vi.spyOn(sessionMod, "getCurrentUser").mockResolvedValue(null);

    const { POST } = await import("@/app/api/reports/route");
    const { PATCH } = await import("@/app/api/admin/reports/route");

    const fbRes = await POST(
      new Request("http://localhost:3000/api/reports", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({
          submissionType: "feedback",
          category: "feature_suggestion",
          subject: "Weekly nutrition PDF",
          description: "Would love a weekly nutrition summary export in Mizanak.",
        }),
      })
    );
    expect(fbRes.status).toBe(201);
    const fbJson = await fbRes.json();
    expect(fbJson.submissionType).toBe("feedback");
    expect(fbJson.reportCode).toMatch(/^FDB-/);

    const contactRes = await POST(
      new Request("http://localhost:3000/api/reports", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({
          submissionType: "contact",
          category: "general_inquiry",
          subject: "Hello Mizanak",
          contactEmail: "guest@example.com",
          description: "I have a general question about the traditional recipes database.",
        }),
      })
    );
    expect(contactRes.status).toBe(201);
    const contactJson = await contactRes.json();
    expect(contactJson.submissionType).toBe("contact");
    expect(contactJson.reportCode).toMatch(/^CNT-/);

    // Invalid email on contact rejected with 400
    const badEmailRes = await POST(
      new Request("http://localhost:3000/api/reports", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({
          submissionType: "contact",
          category: "general_inquiry",
          contactEmail: "not-an-email",
          description: "Valid description length here for email test.",
        }),
      })
    );
    expect(badEmailRes.status).toBe(400);

    // Non-admin cannot PATCH admin reports (401 guest, 403 ordinary USER)
    const patchGuest = await PATCH(
      new Request("http://localhost:3000/api/admin/reports", {
        method: "PATCH",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({
          id: "00000000-0000-0000-0000-000000000001",
          status: "in_review",
        }),
      })
    );
    expect(patchGuest.status).toBe(401);

    spy.mockResolvedValueOnce({
      id: "u-regular",
      name: "Regular User",
      email: "user@example.com",
      role: "USER",
    });
    const patchUser = await PATCH(
      new Request("http://localhost:3000/api/admin/reports", {
        method: "PATCH",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({
          id: "00000000-0000-0000-0000-000000000001",
          status: "in_review",
        }),
      })
    );
    expect(patchUser.status).toBe(403);

    spy.mockRestore();
  });
});
