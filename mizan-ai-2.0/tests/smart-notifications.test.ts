import { describe, it, expect } from "vitest";
import { createECDH, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  evaluateSmartNotifications,
  evaluateTimingAndAntiSpam,
  analyzeWeeklyBehavior,
  isWithinQuietHours,
  type UserNotificationContext,
  type NotificationPreferences,
} from "@/lib/notifications/notification-engine";
import {
  enhanceNotificationWithAI,
  validateNotificationCopy,
} from "@/lib/notifications/ai-copy";
import {
  buildVapidAuthHeader,
  encryptWebPushPayload,
  isValidPushEndpoint,
  sendWebPushNotification,
} from "@/lib/notifications/web-push";
import { NOTIFICATION_TABLES_DDL } from "@/lib/notifications/notification-store";
import manifest from "@/app/manifest";

function makeCtx(overrides: Partial<UserNotificationContext> = {}): UserNotificationContext {
  // 2026-12-28T10:00:00Z = 12:00 Asia/Beirut (UTC+2 in winter)
  return {
    userId: "11111111-1111-4111-8111-111111111111",
    now: new Date("2026-12-28T10:00:00Z"),
    timezone: "Asia/Beirut",
    preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
    goal: "muscle_gain",
    primarySport: "football",
    targets: { calories: 2200, protein: 150, carbs: 250, fat: 70 },
    todayMeals: [],
    recentMeals14d: [],
    todayActivities: [],
    recentActivities14d: [],
    dailyGoalsCompletedCount: 0,
    dailyGoalsTotal: 4,
    recentNotifications7d: [],
    lastAppEngagementAt: new Date("2026-12-28T08:00:00Z"),
    ...overrides,
  };
}

function generateTestEcdhKeyPair() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const toB64Url = (b: Buffer) =>
    b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return {
    publicKey: toB64Url(ecdh.getPublicKey()),
    privateKey: toB64Url(ecdh.getPrivateKey()),
    auth: toB64Url(randomBytes(16)),
  };
}

describe("MIZANA Smart Adaptive Notification Engine — All 20 Acceptance Scenarios", () => {
  it("Scenario 1 & 13: New Arabic user with no meals logged receives warm morning reminder (not repeated)", () => {
    // 08:00 UTC = 10:00 Asia/Beirut (after default breakfast hour 9)
    const ctx = makeCtx({
      now: new Date("2026-12-28T08:00:00Z"),
      preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, language: "ar" },
      primarySport: "general_fitness",
    });

    const first = evaluateSmartNotifications(ctx);
    expect(first.selected).not.toBeNull();
    expect(first.selected?.category).toBe("meal_reminder");
    expect(first.selected?.reasonCode).toBe("no_meals_logged_today");
    expect(first.selected?.body).toContain("صباح الخير");

    // Re-evaluating later the same day with same dedupeKey in recent history must suppress repeat
    const second = evaluateSmartNotifications({
      ...ctx,
      now: new Date("2026-12-28T13:00:00Z"),
      recentNotifications7d: [
        {
          id: "n-1",
          category: "meal_reminder",
          dedupeKey: first.selected!.dedupeKey,
          createdAt: "2026-12-28T08:00:00Z",
          readAt: null,
        },
      ],
    });
    expect(second.selected).toBeNull();
    expect(second.suppressedReasons.some((r) => r.includes("duplicate_dedupe_key"))).toBe(true);
  });

  it("Scenario 2: User who logged breakfast only gets gentle incomplete-tracking check-in in afternoon", () => {
    // 14:30 UTC = 16:30 Asia/Beirut
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T14:30:00Z"),
        primarySport: "general_fitness",
        todayMeals: [
          {
            mealType: "breakfast",
            calories: 380,
            protein: 22,
            carbs: 45,
            fat: 12,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T07:00:00Z",
          },
        ],
      })
    );

    expect(res.selected).not.toBeNull();
    expect(res.selected?.category).toBe("nutrition_progress");
    expect(res.selected?.reasonCode).toBe("partial_meal_tracking");
    expect(res.selected?.body).toContain("ما نسينا باقي أكلك");
  });

  it("Scenario 3: User who has already reached protein target does NOT get protein reminder", () => {
    // 14:00 UTC = 16:00 Asia/Beirut; 2 meals logged, 155g / 150g protein, 1300 / 2200 kcal
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T14:00:00Z"),
        primarySport: "general_fitness",
        todayMeals: [
          {
            mealType: "breakfast",
            calories: 550,
            protein: 65,
            carbs: 40,
            fat: 14,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T07:00:00Z",
          },
          {
            mealType: "lunch",
            calories: 750,
            protein: 90,
            carbs: 55,
            fat: 16,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T11:30:00Z",
          },
        ],
      })
    );

    expect(res.selected?.category).not.toBe("protein_goal");
  });

  it("Scenario 3b: User with sufficient logged food but low protein gets supportive protein suggestion", () => {
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T14:00:00Z"),
        primarySport: "general_fitness",
        todayMeals: [
          {
            mealType: "breakfast",
            calories: 500,
            protein: 14,
            carbs: 80,
            fat: 12,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T07:00:00Z",
          },
          {
            mealType: "lunch",
            calories: 650,
            protein: 24,
            carbs: 95,
            fat: 18,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T11:30:00Z",
          },
        ],
      })
    );

    expect(res.selected?.category).toBe("protein_goal");
    expect(res.selected?.reasonCode).toBe("protein_below_target");
    expect(res.selected?.requiresAiEnhancement).toBe(true);
  });

  it("Scenario 4: User approaching calorie target (85%) gets smart meal planning reminder", () => {
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T15:00:00Z"),
        primarySport: "general_fitness",
        todayMeals: [
          {
            mealType: "lunch",
            calories: 1900,
            protein: 95,
            carbs: 210,
            fat: 60,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T11:00:00Z",
          },
        ],
      })
    );

    expect(res.selected?.category).toBe("calorie_goal");
    expect(res.selected?.reasonCode).toBe("approaching_calorie_target");
    expect(res.selected?.body).toContain("قربنا من هدفنا اليوم");
  });

  it("Scenario 5: User who exceeded calorie target gets gentle supportive message with ZERO shaming or restriction", () => {
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T16:00:00Z"),
        primarySport: "general_fitness",
        todayMeals: [
          {
            mealType: "lunch",
            calories: 2550,
            protein: 100,
            carbs: 280,
            fat: 95,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T12:00:00Z",
          },
        ],
      })
    );

    expect(res.selected?.category).toBe("calorie_goal");
    expect(res.selected?.reasonCode).toBe("exceeded_calorie_target_supportive");
    const check = validateNotificationCopy({
      title: res.selected!.title,
      body: res.selected!.body,
      locale: "ar",
    });
    expect(check.ok).toBe(true);
  });

  it("Scenario 6: User who completed daily goals receives verified achievement celebration", () => {
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T16:00:00Z"),
        dailyGoalsCompletedCount: 4,
        dailyGoalsTotal: 4,
        todayMeals: [
          {
            mealType: "breakfast",
            calories: 900,
            protein: 70,
            carbs: 110,
            fat: 25,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T07:00:00Z",
          },
          {
            mealType: "dinner",
            calories: 1250,
            protein: 85,
            carbs: 135,
            fat: 42,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T15:00:00Z",
          },
        ],
      })
    );

    expect(res.selected?.category).toBe("achievement");
    expect(res.selected?.reasonCode).toBe("daily_goals_completed");
    expect(res.selected?.body).toContain("يا بطل");
  });

  it("Scenario 7 & 8: Exercise gap triggers gentle nudge; consistent weekly exercise triggers praise", () => {
    // Scenario 7: last workout 4 days ago, meals already logged today (so meal reminder won't preempt)
    const gapRes = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T10:00:00Z"), // 12:00 Beirut
        todayMeals: [
          {
            mealType: "breakfast",
            calories: 500,
            protein: 35,
            carbs: 55,
            fat: 14,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T07:00:00Z",
          },
        ],
        recentActivities14d: [
          {
            activityDate: "2026-12-23",
            category: "sport_training",
            durationMinutes: 60,
            completedAt: "2026-12-23T15:00:00Z",
          },
        ],
      })
    );
    expect(gapRes.selected?.category).toBe("exercise_activity");
    expect(gapRes.selected?.reasonCode).toBe("exercise_gap_3_plus_days");
    expect(gapRes.selected?.body).toContain("اشتقنالك بالنشاط");

    // Scenario 8: consistent 4 workouts this week (yesterday + 2d + 4d + 5d ago)
    const consistentRes = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T10:00:00Z"),
        todayMeals: [
          {
            mealType: "breakfast",
            calories: 500,
            protein: 35,
            carbs: 55,
            fat: 14,
            loggedDate: "2026-12-28",
            createdAt: "2026-12-28T07:00:00Z",
          },
        ],
        recentActivities14d: [
          { activityDate: "2026-12-27", category: "cardio", durationMinutes: 35, completedAt: "2026-12-27T14:00:00Z" },
          { activityDate: "2026-12-26", category: "strength", durationMinutes: 45, completedAt: "2026-12-26T14:00:00Z" },
          { activityDate: "2026-12-24", category: "sport_training", durationMinutes: 60, completedAt: "2026-12-24T14:00:00Z" },
          { activityDate: "2026-12-23", category: "cardio", durationMinutes: 30, completedAt: "2026-12-23T14:00:00Z" },
        ],
      })
    );
    expect(consistentRes.selected?.category).toBe("exercise_activity");
    expect(consistentRes.selected?.reasonCode).toBe("consistent_exercise_week");
  });

  it("Scenario 9: User inactive for a full week receives one supportive re-engagement check-in", () => {
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T10:00:00Z"),
        lastAppEngagementAt: new Date("2026-12-19T10:00:00Z"),
        todayMeals: [],
        recentMeals14d: [],
        todayActivities: [],
        recentActivities14d: [],
      })
    );

    expect(res.selected?.category).toBe("inactivity_reengagement");
    expect(res.selected?.reasonCode).toBe("inactive_7_days");
  });

  it("Scenario 10 & 11: Disabled notifications and quiet hours block non-critical notifications strictly", () => {
    // Scenario 10: disabled completely
    const disabledPrefs: NotificationPreferences = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      inAppEnabled: false,
      pushEnabled: false,
    };
    const disabledRes = evaluateSmartNotifications(
      makeCtx({ now: new Date("2026-12-28T08:00:00Z"), preferences: disabledPrefs })
    );
    expect(disabledRes.selected).toBeNull();

    // Scenario 11: quiet hours (22:00 -> 08:00), test at 23:30 Asia/Beirut (21:30 UTC)
    expect(isWithinQuietHours(23, 22, 8)).toBe(true);
    expect(isWithinQuietHours(3, 22, 8)).toBe(true);
    expect(isWithinQuietHours(11, 22, 8)).toBe(false);

    const quietRes = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T21:30:00Z"), // 23:30 Asia/Beirut
        dailyGoalsCompletedCount: 4,
        todayMeals: [
          { mealType: "dinner", calories: 2000, protein: 150, carbs: 220, fat: 65, loggedDate: "2026-12-28", createdAt: "2026-12-28T20:00:00Z" },
        ],
      })
    );
    expect(quietRes.selected).toBeNull();
    expect(quietRes.suppressedReasons.some((r) => r.includes("quiet_hours"))).toBe(true);
  });

  it("Scenario 12: Repeatedly ignored notifications automatically extend cooldown (frequency adaptation)", () => {
    const now = new Date("2026-12-28T10:00:00Z");
    const gate = evaluateTimingAndAntiSpam({
      category: "meal_reminder",
      dedupeKey: "meal_reminder:first_meal:2026-12-28",
      priority: "normal",
      preferences: DEFAULT_NOTIFICATION_PREFERENCES,
      timezone: "Asia/Beirut",
      now,
      recentNotifications7d: [
        { id: "1", category: "meal_reminder", dedupeKey: "m1", createdAt: "2026-12-27T16:00:00Z", readAt: null },
        { id: "2", category: "meal_reminder", dedupeKey: "m2", createdAt: "2026-12-26T08:00:00Z", readAt: null },
        { id: "3", category: "meal_reminder", dedupeKey: "m3", createdAt: "2026-12-25T08:00:00Z", readAt: null },
      ],
    });

    expect(gate.allowed).toBe(false);
    expect(gate.reason).toBe("adapted_ignored_cooldown");
    expect(gate.ignoredCategoryCount).toBe(3);
  });

  it("Scenario 14 & 15: English user & user switching language immediately receive pure target-language copy", () => {
    const enRes = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T08:00:00Z"),
        preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, language: "en" },
      })
    );
    expect(enRes.selected?.body).toContain("Good morning");
    expect(/[\u0600-\u06FF]/.test(enRes.selected!.body)).toBe(false);

    // Same user switches language to Arabic
    const arRes = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T08:00:00Z"),
        preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, language: "ar" },
      })
    );
    expect(arRes.selected?.body).toContain("صباح الخير");
    expect(validateNotificationCopy({ title: arRes.selected!.title, body: arRes.selected!.body, locale: "ar" }).ok).toBe(true);
  });

  it("Feature 4 & 5: Weekly behavior intelligence & AI copy validator rejects hallucinated numbers or shaming", async () => {
    const weekly = analyzeWeeklyBehavior({
      todayDate: "2026-12-28",
      targets: { calories: 2000, protein: 140 },
      recentActivities14d: [],
      recentMeals14d: [
        { mealType: "breakfast", calories: 1800, protein: 130, carbs: 200, fat: 55, loggedDate: "2026-12-22", createdAt: "2026-12-22T10:00:00Z" },
        { mealType: "lunch", calories: 1900, protein: 135, carbs: 210, fat: 60, loggedDate: "2026-12-23", createdAt: "2026-12-23T10:00:00Z" },
        { mealType: "dinner", calories: 1850, protein: 128, carbs: 190, fat: 58, loggedDate: "2026-12-24", createdAt: "2026-12-24T10:00:00Z" },
      ],
    });
    expect(weekly.daysWithMeals).toBe(3);
    expect(weekly.droppedOffLast2Days).toBe(true);

    // Reject fabricated number (999) or shaming language in AI copy validator
    expect(
      validateNotificationCopy({
        title: "Great week!",
        body: "You burned 999 calories and ran a marathon!",
        locale: "en",
        allowedNumbers: [3, 0],
      }).ok
    ).toBe(false);

    expect(
      validateNotificationCopy({
        title: "Skip dinner tonight",
        body: "You overate again so stop eating immediately.",
        locale: "en",
      }).ok
    ).toBe(false);

    // AI enhancement safely falls back to verified deterministic copy if Gemini outputs invalid text
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T14:00:00Z"),
        primarySport: "general_fitness",
        todayMeals: [
          { mealType: "breakfast", calories: 500, protein: 12, carbs: 80, fat: 12, loggedDate: "2026-12-28", createdAt: "2026-12-28T07:00:00Z" },
          { mealType: "lunch", calories: 600, protein: 20, carbs: 90, fat: 16, loggedDate: "2026-12-28", createdAt: "2026-12-28T11:30:00Z" },
        ],
      })
    );
    const enhanced = await enhanceNotificationWithAI(
      res.selected!,
      { locale: "ar", goal: "muscle_gain" },
      {
        callGeminiFn: async () => ({
          ok: true,
          text: JSON.stringify({ title: "كسلان!", body: "فشلت اليوم ولا تأكل شيء!" }),
        }),
      }
    );
    expect(enhanced.aiGenerated).toBe(false);
    expect(enhanced.body).toBe(res.selected!.body);
  });

  it("Scenario 16, 17, 18: PWA Manifest, Service Worker, RFC 8291/8292 Web Push encryption, SSRF block & 410 expired cleanup", async () => {
    // Scenario 17: Verify PWA manifest & Service Worker exist with push + notificationclick handlers
    const webManifest = manifest();
    expect(webManifest.display).toBe("standalone");
    expect(webManifest.start_url).toBe("/");
    const swPath = path.resolve(process.cwd(), "public", "sw.js");
    const swContent = fs.readFileSync(swPath, "utf8");
    expect(swContent).toContain('addEventListener("push"');
    expect(swContent).toContain('addEventListener("notificationclick"');

    // SSRF protection on push endpoints
    expect(isValidPushEndpoint("https://fcm.googleapis.com/fcm/send/abc123")).toBe(true);
    expect(isValidPushEndpoint("http://localhost:3000/push")).toBe(false);
    expect(isValidPushEndpoint("https://169.254.169.254/latest/meta-data")).toBe(false);

    // Real RFC 8292 VAPID ES256 JWT + RFC 8291 aes128gcm payload encryption
    const vapid = generateTestEcdhKeyPair();
    const client = generateTestEcdhKeyPair();
    const authHeader = buildVapidAuthHeader({
      audience: "https://fcm.googleapis.com",
      subject: "mailto:support@mizanak.app",
      publicKeyB64Url: vapid.publicKey,
      privateKeyB64Url: vapid.privateKey,
    });
    expect(authHeader.authorization).toMatch(/^vapid t=[^.]+\.[^.]+\.[^,]+, k=/);

    const encrypted = encryptWebPushPayload(JSON.stringify({ title: "ميزانك", body: "مرحبا" }), {
      p256dh: client.publicKey,
      auth: client.auth,
    });
    expect(encrypted.length).toBeGreaterThan(86 + 16);

    // Scenario 18: Expired push subscription (HTTP 410 Gone) is flagged expired=true immediately (1 attempt, no retry)
    const outcome410 = await sendWebPushNotification(
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/expired-token",
        keys: { p256dh: client.publicKey, auth: client.auth },
      },
      { title: "Mizanak", body: "Daily check-in", url: "/", category: "meal_reminder" },
      {
        vapidOverride: {
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
          subject: "mailto:support@mizanak.app",
        },
        fetchFn: async () => new Response("Gone", { status: 410 }),
      }
    );
    expect(outcome410.ok).toBe(false);
    expect(outcome410.expired).toBe(true);
    expect(outcome410.statusCode).toBe(410);
    expect(outcome410.attempts).toBe(1);

    // Scenario 16: Denied push permission fallback still allows in-app notifications cleanly
    const inAppFallback = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2026-12-28T08:00:00Z"),
        preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, inAppEnabled: true, pushEnabled: false },
      })
    );
    expect(inAppFallback.selected).not.toBeNull();
  });

  it("Scenario 19 & 20: Isolated PostgreSQL 16 (PGlite) enforces duplicate idempotency AND full ON DELETE CASCADE on account deletion", async () => {
    const pg = new PGlite();
    await pg.exec(`
      CREATE TABLE mizan_users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL UNIQUE
      );
      ${NOTIFICATION_TABLES_DDL}
    `);

    const userRes = await pg.query<{ id: string }>(
      `INSERT INTO mizan_users (email) VALUES ('test-cascade@mizanak.app') RETURNING id`
    );
    const uid = userRes.rows[0].id;

    // Insert preferences + push subscription + notification
    await pg.query(
      `INSERT INTO mizan_notification_preferences (user_id, language) VALUES ($1, 'ar')`,
      [uid]
    );
    await pg.query(
      `INSERT INTO mizan_push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, 'https://fcm.googleapis.com/fcm/send/u1', 'p256key', 'authkey')`,
      [uid]
    );

    // Scenario 19: Duplicate notification delivery attempt with identical (user_id, dedupe_key) is silently deduplicated
    const ins1 = await pg.query<{ id: string }>(
      `INSERT INTO mizan_notifications (user_id, category, title, body, dedupe_key)
       VALUES ($1, 'meal_reminder', 'صباح الخير', 'شو أكلت اليوم؟', 'meal_reminder:first_meal:2026-12-28')
       ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING id`,
      [uid]
    );
    const ins2 = await pg.query<{ id: string }>(
      `INSERT INTO mizan_notifications (user_id, category, title, body, dedupe_key)
       VALUES ($1, 'meal_reminder', 'صباح الخير', 'شو أكلت اليوم؟', 'meal_reminder:first_meal:2026-12-28')
       ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING id`,
      [uid]
    );
    expect(ins1.rows.length).toBe(1);
    expect(ins2.rows.length).toBe(0);

    await pg.query(
      `INSERT INTO mizan_notification_deliveries (notification_id, user_id, channel, status) VALUES ($1, $2, 'in_app', 'delivered')`,
      [ins1.rows[0].id, uid]
    );

    // Scenario 20: Deleting user account cascades and removes ALL notifications, preferences, push subscriptions, and deliveries
    await pg.query(`DELETE FROM mizan_users WHERE id = $1`, [uid]);

    const [nCount, pCount, sCount, dCount] = await Promise.all([
      pg.query<{ c: number }>(`SELECT count(*)::int AS c FROM mizan_notifications WHERE user_id = $1`, [uid]),
      pg.query<{ c: number }>(`SELECT count(*)::int AS c FROM mizan_notification_preferences WHERE user_id = $1`, [uid]),
      pg.query<{ c: number }>(`SELECT count(*)::int AS c FROM mizan_push_subscriptions WHERE user_id = $1`, [uid]),
      pg.query<{ c: number }>(`SELECT count(*)::int AS c FROM mizan_notification_deliveries WHERE user_id = $1`, [uid]),
    ]);
    expect(nCount.rows[0].c).toBe(0);
    expect(pCount.rows[0].c).toBe(0);
    expect(sCount.rows[0].c).toBe(0);
    expect(dCount.rows[0].c).toBe(0);
    await pg.close();
  });

  it("Security & RBAC: Notification APIs enforce 401 for unauthenticated users and 403 CSRF on cross-origin mutations", async () => {
    const notifRoute = await import("@/app/api/notifications/route");
    const prefsRoute = await import("@/app/api/notifications/preferences/route");
    const pushRoute = await import("@/app/api/notifications/push/route");
    const adminNotifRoute = await import("@/app/api/admin/notifications/route");
    const dispatchRoute = await import("@/app/api/notifications/dispatch/route");

    const unauthGet = await notifRoute.GET(new Request("http://localhost:3000/api/notifications"));
    expect(unauthGet.status).toBe(401);

    const unauthPrefs = await prefsRoute.GET();
    expect(unauthPrefs.status).toBe(401);

    const unauthAdmin = await adminNotifRoute.GET(
      new Request("http://localhost:3000/api/admin/notifications")
    );
    expect(unauthAdmin.status).toBe(401);

    const badOriginPush = await pushRoute.POST(
      new Request("http://localhost:3000/api/notifications/push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example",
          Host: "localhost:3000",
        },
        body: JSON.stringify({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "a".repeat(65), auth: "b".repeat(22) } }),
      })
    );
    expect(badOriginPush.status).toBe(403);

    const unauthDispatch = await dispatchRoute.POST(
      new Request("http://localhost:3000/api/notifications/dispatch", {
        method: "POST",
        headers: {
          Origin: "http://localhost:3000",
          Host: "localhost:3000",
        },
      })
    );
    expect(unauthDispatch.status).toBe(401);
  });

  it("Monthly Progress Recap: notifies user once on the 1st of the month pointing to /activity", () => {
    const res = evaluateSmartNotifications(
      makeCtx({
        now: new Date("2027-01-01T10:00:00Z"), // Jan 1st, 12:00 Asia/Beirut
        primarySport: "general_fitness",
        todayMeals: [
          { mealType: "breakfast", calories: 500, protein: 35, carbs: 55, fat: 14, loggedDate: "2027-01-01", createdAt: "2027-01-01T07:00:00Z" },
        ],
        recentMeals14d: [
          { mealType: "lunch", calories: 800, protein: 50, carbs: 80, fat: 22, loggedDate: "2026-12-30", createdAt: "2026-12-30T11:00:00Z" },
        ],
      })
    );
    expect(res.selected?.reasonCode).toBe("monthly_progress_recap");
    expect(res.selected?.actionUrl).toBe("/activity");
    expect(res.selected?.dedupeKey).toBe("monthly_progress:recap:2027-01");
  });
});
