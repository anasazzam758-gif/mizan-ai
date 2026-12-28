import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, vi } from "vitest";
import {
  sanitizeErrorMessage,
  appendErrorToLocalFile,
  formatErrorsAsTextReport,
  recordAppError,
  type RecordedAppError,
} from "@/lib/monitoring/error-tracker";

describe("MIZANA Persistent Error Tracking & Daily Report Export", () => {
  it("redacts sensitive credentials, DB URLs, Gemini API keys, and Bearer tokens", () => {
    const raw =
      "Failed connecting to postgresql://user:supersecret@ep-host/neondb with key AIzaSyA12345678901234567890123456789012 and Bearer abcdef.12345.xyz";
    const safe = sanitizeErrorMessage(raw);
    expect(safe).not.toContain("supersecret");
    expect(safe).not.toContain("AIzaSyA1234567890");
    expect(safe).not.toContain("abcdef.12345.xyz");
    expect(safe).toContain("[REDACTED_DB_URL]");
    expect(safe).toContain("[REDACTED_GEMINI_KEY]");
    expect(safe).toContain("Bearer [REDACTED]");
  });

  it("writes daily .log and .jsonl files safely with user details and redacted metadata", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mizan-err-test-"));
    try {
      const entry = await recordAppError({
        route: "POST /api/chat",
        errorCode: "CHAT_PROFILE_QUERY_ERROR",
        message: 'relation "mizan_daily_activities" does not exist',
        statusCode: 500,
        userId: "user-123",
        userEmail: "qa@example.com",
        userName: "QA User",
        ipAddress: "127.0.0.1",
        metadata: { password: "never-store-this", pgCode: "42P01" },
      });

      expect(entry.metadata?.password).toBe("[REDACTED]");
      expect(entry.metadata?.pgCode).toBe("42P01");

      const written = appendErrorToLocalFile(entry, tmpDir);
      expect(written).not.toBeNull();
      expect(fs.existsSync(written!.logFile)).toBe(true);
      expect(fs.existsSync(written!.jsonlFile)).toBe(true);

      const logText = fs.readFileSync(written!.logFile, "utf8");
      expect(logText).toContain("POST /api/chat");
      expect(logText).toContain("QA User <qa@example.com>");
      expect(logText).toContain("CHAT_PROFILE_QUERY_ERROR");
      expect(logText).not.toContain("never-store-this");

      const parsedJsonl = JSON.parse(fs.readFileSync(written!.jsonlFile, "utf8").trim()) as RecordedAppError;
      expect(parsedJsonl.userEmail).toBe("qa@example.com");
      expect(parsedJsonl.errorCode).toBe("CHAT_PROFILE_QUERY_ERROR");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("formats a clean daily text report for export", () => {
    const sample: RecordedAppError = {
      id: "err-1",
      createdAt: "2026-12-28T11:33:00.000Z",
      route: "POST /api/chat",
      errorCode: "CHAT_ROUTE_EXCEPTION",
      statusCode: 500,
      message: 'column "primary_sport" does not exist',
      userId: "u-1",
      userEmail: "member@example.com",
      userName: "Member One",
      guestSessionId: null,
      requestId: "req-1",
      ipAddress: "10.0.0.1",
      userAgent: "Chrome",
      metadata: null,
    };

    const report = formatErrorsAsTextReport([sample], 7);
    expect(report).toContain("MIZAN AI 2.0 — Daily User Error Report");
    expect(report).toContain("Total Errors : 1");
    expect(report).toContain("Member One <member@example.com>");
    expect(report).toContain('column "primary_sport" does not exist');
  });

  it("enforces Admin RBAC on GET /api/admin/errors (401 guest, 403 ordinary user)", async () => {
    const sessionMod = await import("@/lib/auth/session");
    const spy = vi.spyOn(sessionMod, "getCurrentUser");

    const { GET } = await import("@/app/api/admin/errors/route");

    spy.mockResolvedValueOnce(null);
    const resGuest = await GET(new Request("http://localhost:3000/api/admin/errors"));
    expect(resGuest.status).toBe(401);

    spy.mockResolvedValueOnce({
      id: "u-regular",
      name: "Regular",
      email: "regular@example.com",
      role: "USER",
    });
    const resUser = await GET(new Request("http://localhost:3000/api/admin/errors"));
    expect(resUser.status).toBe(403);

    spy.mockRestore();
  });

  it("localizes backend error codes and raw English errors for Arabic RTL UI", async () => {
    const { localizeApiError } = await import("@/lib/i18n/error-messages");
    expect(
      localizeApiError("PROFILE_SAVE_FAILED", "Failed to save profile.", true, "خطأ", "Err")
    ).toContain("تعذر حفظ بيانات الملف");
    expect(
      localizeApiError(undefined, "Failed to save profile.", true, "تعذر الحفظ", "Err")
    ).toBe("تعذر الحفظ");
    expect(
      localizeApiError("PROFILE_SAVE_FAILED", "Failed to save profile.", false, "خطأ", "Err")
    ).toContain("Could not save your profile");
  });

  it("sanitizes user bug report paths, enforces validation/CSRF on POST /api/reports, and isolates admin review", async () => {
    const { sanitizePagePath, generateReportCode } = await import("@/lib/monitoring/user-reports");
    expect(sanitizePagePath("https://mizan-ai-2-0.vercel.app/profile?token=secret123")).toBe("/profile");
    expect(generateReportCode()).toMatch(/^REP-\d{8}-[A-F0-9]{4}$/);

    const sessionMod = await import("@/lib/auth/session");
    const spy = vi.spyOn(sessionMod, "getCurrentUser").mockResolvedValue(null);

    const { POST } = await import("@/app/api/reports/route");

    // Cross-origin CSRF rejected
    const csrfRes = await POST(
      new Request("http://localhost:3000/api/reports", {
        method: "POST",
        headers: { origin: "https://evil.example", "content-type": "application/json" },
        body: JSON.stringify({ category: "other", description: "This is a valid test bug report." }),
      })
    );
    expect(csrfRes.status).toBe(403);

    // Too short description rejected
    const badRes = await POST(
      new Request("http://localhost:3000/api/reports", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({ category: "other", description: "short" }),
      })
    );
    expect(badRes.status).toBe(400);

    // Valid report accepted with REP- code
    const okRes = await POST(
      new Request("http://localhost:3000/api/reports", {
        method: "POST",
        headers: { origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({
          category: "ai_wrong_answer",
          pagePath: "/profile?secret=abc",
          description: "The calorie number looked reversed in Arabic RTL layout.",
        }),
      })
    );
    expect(okRes.status).toBe(201);
    const okJson = await okRes.json();
    expect(okJson.ok).toBe(true);
    expect(okJson.reportCode).toMatch(/^REP-\d{8}-[A-F0-9]{4}$/);

    // Admin reports endpoint enforces RBAC (401 guest, 403 ordinary USER)
    const { GET: getAdminReports } = await import("@/app/api/admin/reports/route");
    const unauthRep = await getAdminReports(new Request("http://localhost:3000/api/admin/reports"));
    expect(unauthRep.status).toBe(401);

    spy.mockResolvedValueOnce({
      id: "u-regular",
      name: "Regular",
      email: "regular@example.com",
      role: "USER",
    });
    const forbiddenRep = await getAdminReports(new Request("http://localhost:3000/api/admin/reports"));
    expect(forbiddenRep.status).toBe(403);

    spy.mockRestore();
  });

  it("exposes secret-free /api/health status without leaking env vars", async () => {
    const prevDb = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const { GET } = await import("@/app/api/health/route");
      const res = await GET();
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.status).toBe("degraded");
      expect(body.dbConnected).toBe(false);
      expect(JSON.stringify(body)).not.toContain("postgresql://");
    } finally {
      if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
    }
  });

  it("Journey 4: AI orchestrator handles user portion correction transparently with verified DB math", async () => {
    const { runNutritionOrchestrator } = await import("@/lib/ai/orchestrator");
    const { buildIndexedEntryFromRecord, matchFoodsInCatalog } = await import("@/lib/nutrition/food-engine");

    const baklava = {
      id: "food-baklava",
      name: "Baklava",
      nameAr: "بقلاوة",
      calories: 428,
      protein: 6.7,
      carbs: 37.6,
      fat: 29.0,
      fiber: 2,
      servingSizeGrams: 100,
      servingUnitEn: "100g",
      servingUnitAr: "100 غرام",
      isEstimated: false,
      hasNutritionData: true,
      nutritionDataStatus: "verified",
      confidenceLevel: "high",
      nutritionCompleteness: "verified" as const,
    };
    const catalog = [buildIndexedEntryFromRecord(baklava)];
    let capturedPrompt = "";

    const out = await runNutritionOrchestrator(
      {
        userMessage: "لا غلط، أنا أكلت 150 غرام بقلاوة مش 100",
        locale: "ar",
        history: [
          { role: "user", parts: [{ text: "أكلت بقلاوة" }] },
          { role: "model", parts: [{ text: "100 غرام بقلاوة تحتوي على 428 سعرة." }] },
        ],
        profile: null,
        todayTotals: { calories: 0, protein: 0, carbs: 0, fat: 0, mealCount: 0 },
        requestId: "req-correction-test",
      },
      {
        searchFoodsWithResolutionFn: async (q, limit = 5) => matchFoodsInCatalog(q, catalog, limit),
        getFoodByIdFn: async (id) => (id === "food-baklava" ? baklava : null),
        callGeminiFn: async (params) => {
          capturedPrompt = params.systemInstruction;
          return {
            ok: true,
            text: JSON.stringify({
              reply: "شكراً على التصحيح! لـ 150 غرام من البقلاوة القيمة الموثّقة هي 642 سعرة.",
              card: {
                type: "meal_confirmation",
                data: {
                  name: "بقلاوة",
                  mealType: "snack",
                  quantityGrams: 150,
                  calories: 9999, // deliberately wrong LLM value — server must override!
                  protein: 0,
                  carbs: 0,
                  fat: 0,
                  source: "verified_db",
                  matchedFoodId: "food-baklava",
                },
              },
            }),
          };
        },
      }
    );

    expect(capturedPrompt).toContain("acknowledge the correction transparently");
    expect(out.structuredCard?.type).toBe("meal_confirmation");
    // Server deterministically overrides hallucinated 9999 with 428 * 1.5 = 642
    expect(out.structuredCard?.data?.calories).toBe(642);
    expect(out.structuredCard?.data?.quantityGrams).toBe(150);
  });
});
