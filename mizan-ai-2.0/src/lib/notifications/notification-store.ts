import { createHash } from "node:crypto";
import { db, sql as neonSql } from "@/db";
import {
  dailyActivities,
  dailyActivitySummaries,
  meals,
  userProfiles,
  users,
} from "@/db/schema";
import { and, desc, eq, gte } from "drizzle-orm";
import { getLocalDateString, shiftDateString } from "@/lib/activity/activity-engine";
import { logEvent } from "@/lib/security/logger";
import {
  ACTIVE_NOTIFICATION_CATEGORIES,
  DEFAULT_NOTIFICATION_PREFERENCES,
  evaluateSmartNotifications,
  type NotificationCategory,
  type NotificationLocale,
  type NotificationPreferences,
  type NotificationPriority,
  type RecentNotificationRecord,
} from "@/lib/notifications/notification-engine";
import { enhanceNotificationWithAI } from "@/lib/notifications/ai-copy";
import {
  getVapidConfig,
  isValidPushEndpoint,
  sendWebPushNotification,
  type PushSubscriptionInput,
} from "@/lib/notifications/web-push";

export interface StoredNotification {
  id: string;
  userId: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  body: string;
  actionUrl: string;
  dedupeKey: string;
  reasonCode: string;
  aiGenerated: boolean;
  readAt: string | null;
  clickedAt: string | null;
  createdAt: string;
}

export interface StoredPushSubscriptionSummary {
  id: string;
  platform: string;
  active: boolean;
  failureCount: number;
  lastSuccessAt: string | null;
  expiredAt: string | null;
  createdAt: string;
  endpointHost: string;
}

export const NOTIFICATION_TABLES_DDL = `
CREATE TABLE IF NOT EXISTS mizan_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES mizan_users(id) ON DELETE CASCADE,
  in_app_enabled boolean NOT NULL DEFAULT true,
  push_enabled boolean NOT NULL DEFAULT false,
  language text NOT NULL DEFAULT 'ar',
  quiet_hours_start integer NOT NULL DEFAULT 22,
  quiet_hours_end integer NOT NULL DEFAULT 8,
  max_daily_notifications integer NOT NULL DEFAULT 3,
  min_hours_between_notifications integer NOT NULL DEFAULT 3,
  preferred_breakfast_hour integer NOT NULL DEFAULT 9,
  preferred_lunch_hour integer NOT NULL DEFAULT 14,
  preferred_dinner_hour integer NOT NULL DEFAULT 20,
  motivational_enabled boolean NOT NULL DEFAULT true,
  weekly_summary_enabled boolean NOT NULL DEFAULT true,
  exercise_reminders_enabled boolean NOT NULL DEFAULT true,
  meal_reminders_enabled boolean NOT NULL DEFAULT true,
  disabled_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mizan_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
  category text NOT NULL,
  priority text NOT NULL DEFAULT 'normal',
  title text NOT NULL,
  body text NOT NULL,
  action_url text NOT NULL DEFAULT '/',
  dedupe_key text NOT NULL,
  reason_code text NOT NULL DEFAULT 'general',
  ai_generated boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  clicked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mizan_notifications_user_dedupe_uq UNIQUE (user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS mizan_notifications_user_created_idx
  ON mizan_notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS mizan_notifications_user_unread_idx
  ON mizan_notifications (user_id, read_at)
  WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS mizan_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  platform text NOT NULL DEFAULT 'web',
  active boolean NOT NULL DEFAULT true,
  failure_count integer NOT NULL DEFAULT 0,
  last_success_at timestamptz,
  expired_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mizan_push_sub_user_active_idx
  ON mizan_push_subscriptions (user_id, active);

CREATE TABLE IF NOT EXISTS mizan_notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES mizan_notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES mizan_push_subscriptions(id) ON DELETE SET NULL,
  channel text NOT NULL,
  status text NOT NULL,
  http_status integer,
  error_message text,
  attempts integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mizan_notif_deliveries_created_idx
  ON mizan_notification_deliveries (created_at DESC);
`;

let tablesEnsured = false;

export async function ensureNotificationTables(): Promise<void> {
  if (tablesEnsured) return;
  await neonSql`
    CREATE TABLE IF NOT EXISTS mizan_notification_preferences (
      user_id uuid PRIMARY KEY REFERENCES mizan_users(id) ON DELETE CASCADE,
      in_app_enabled boolean NOT NULL DEFAULT true,
      push_enabled boolean NOT NULL DEFAULT false,
      language text NOT NULL DEFAULT 'ar',
      quiet_hours_start integer NOT NULL DEFAULT 22,
      quiet_hours_end integer NOT NULL DEFAULT 8,
      max_daily_notifications integer NOT NULL DEFAULT 3,
      min_hours_between_notifications integer NOT NULL DEFAULT 3,
      preferred_breakfast_hour integer NOT NULL DEFAULT 9,
      preferred_lunch_hour integer NOT NULL DEFAULT 14,
      preferred_dinner_hour integer NOT NULL DEFAULT 20,
      motivational_enabled boolean NOT NULL DEFAULT true,
      weekly_summary_enabled boolean NOT NULL DEFAULT true,
      exercise_reminders_enabled boolean NOT NULL DEFAULT true,
      meal_reminders_enabled boolean NOT NULL DEFAULT true,
      disabled_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await neonSql`
    CREATE TABLE IF NOT EXISTS mizan_notifications (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
      category text NOT NULL,
      priority text NOT NULL DEFAULT 'normal',
      title text NOT NULL,
      body text NOT NULL,
      action_url text NOT NULL DEFAULT '/',
      dedupe_key text NOT NULL,
      reason_code text NOT NULL DEFAULT 'general',
      ai_generated boolean NOT NULL DEFAULT false,
      read_at timestamptz,
      clicked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT mizan_notifications_user_dedupe_uq UNIQUE (user_id, dedupe_key)
    )
  `;
  await neonSql`
    CREATE INDEX IF NOT EXISTS mizan_notifications_user_created_idx
      ON mizan_notifications (user_id, created_at DESC)
  `;
  await neonSql`
    CREATE TABLE IF NOT EXISTS mizan_push_subscriptions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
      endpoint text NOT NULL UNIQUE,
      p256dh text NOT NULL,
      auth text NOT NULL,
      user_agent text,
      platform text NOT NULL DEFAULT 'web',
      active boolean NOT NULL DEFAULT true,
      failure_count integer NOT NULL DEFAULT 0,
      last_success_at timestamptz,
      expired_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await neonSql`
    CREATE INDEX IF NOT EXISTS mizan_push_sub_user_active_idx
      ON mizan_push_subscriptions (user_id, active)
  `;
  await neonSql`
    CREATE TABLE IF NOT EXISTS mizan_notification_deliveries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      notification_id uuid NOT NULL REFERENCES mizan_notifications(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
      subscription_id uuid REFERENCES mizan_push_subscriptions(id) ON DELETE SET NULL,
      channel text NOT NULL,
      status text NOT NULL,
      http_status integer,
      error_message text,
      attempts integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await neonSql`
    CREATE INDEX IF NOT EXISTS mizan_notif_deliveries_created_idx
      ON mizan_notification_deliveries (created_at DESC)
  `;
  tablesEnsured = true;
}

function mapPrefsRow(row: Record<string, unknown> | undefined): NotificationPreferences {
  if (!row) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  const rawDisabled = Array.isArray(row.disabled_categories)
    ? (row.disabled_categories as string[])
    : [];
  const validSet = new Set<string>(ACTIVE_NOTIFICATION_CATEGORIES);
  return {
    inAppEnabled: Boolean(row.in_app_enabled ?? true),
    pushEnabled: Boolean(row.push_enabled ?? false),
    language: row.language === "en" ? "en" : "ar",
    quietHoursStart: Number(row.quiet_hours_start ?? 22),
    quietHoursEnd: Number(row.quiet_hours_end ?? 8),
    maxDailyNotifications: Math.min(6, Math.max(1, Number(row.max_daily_notifications ?? 3))),
    minHoursBetweenNotifications: Math.min(
      12,
      Math.max(1, Number(row.min_hours_between_notifications ?? 3))
    ),
    preferredBreakfastHour: Number(row.preferred_breakfast_hour ?? 9),
    preferredLunchHour: Number(row.preferred_lunch_hour ?? 14),
    preferredDinnerHour: Number(row.preferred_dinner_hour ?? 20),
    motivationalEnabled: Boolean(row.motivational_enabled ?? true),
    weeklySummaryEnabled: Boolean(row.weekly_summary_enabled ?? true),
    exerciseRemindersEnabled: Boolean(row.exercise_reminders_enabled ?? true),
    mealRemindersEnabled: Boolean(row.meal_reminders_enabled ?? true),
    disabledCategories: rawDisabled.filter((c): c is NotificationCategory =>
      validSet.has(c)
    ),
  };
}

function mapNotificationRow(r: Record<string, unknown>): StoredNotification {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    category: String(r.category) as NotificationCategory,
    priority: (String(r.priority || "normal") as NotificationPriority),
    title: String(r.title),
    body: String(r.body),
    actionUrl: String(r.action_url || "/"),
    dedupeKey: String(r.dedupe_key),
    reasonCode: String(r.reason_code || "general"),
    aiGenerated: Boolean(r.ai_generated),
    readAt: r.read_at ? new Date(String(r.read_at)).toISOString() : null,
    clickedAt: r.clicked_at ? new Date(String(r.clicked_at)).toISOString() : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
  };
}

export function detectPlatformFromUserAgent(ua: string | null): string {
  const s = (ua || "").toLowerCase();
  if (/iphone|ipad|ipod/.test(s)) return "ios_web";
  if (/android/.test(s)) return "android_web";
  if (/macintosh|windows|linux/.test(s)) return "desktop_web";
  return "web";
}

export async function getUserNotificationPreferences(
  userId: string
): Promise<NotificationPreferences> {
  await ensureNotificationTables();
  const rows = (await neonSql`
    SELECT * FROM mizan_notification_preferences
    WHERE user_id = ${userId}::uuid
    LIMIT 1
  `) as Record<string, unknown>[];
  return mapPrefsRow(rows[0]);
}

export async function upsertUserNotificationPreferences(
  userId: string,
  patch: Partial<NotificationPreferences>
): Promise<NotificationPreferences> {
  await ensureNotificationTables();
  const current = await getUserNotificationPreferences(userId);
  const next: NotificationPreferences = {
    ...current,
    ...patch,
    disabledCategories: patch.disabledCategories ?? current.disabledCategories,
  };
  const disabledJson = JSON.stringify(next.disabledCategories);

  const rows = (await neonSql`
    INSERT INTO mizan_notification_preferences (
      user_id, in_app_enabled, push_enabled, language,
      quiet_hours_start, quiet_hours_end,
      max_daily_notifications, min_hours_between_notifications,
      preferred_breakfast_hour, preferred_lunch_hour, preferred_dinner_hour,
      motivational_enabled, weekly_summary_enabled,
      exercise_reminders_enabled, meal_reminders_enabled,
      disabled_categories, updated_at
    ) VALUES (
      ${userId}::uuid, ${next.inAppEnabled}, ${next.pushEnabled}, ${next.language},
      ${next.quietHoursStart}, ${next.quietHoursEnd},
      ${next.maxDailyNotifications}, ${next.minHoursBetweenNotifications},
      ${next.preferredBreakfastHour}, ${next.preferredLunchHour}, ${next.preferredDinnerHour},
      ${next.motivationalEnabled}, ${next.weeklySummaryEnabled},
      ${next.exerciseRemindersEnabled}, ${next.mealRemindersEnabled},
      ${disabledJson}::jsonb, now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      in_app_enabled = EXCLUDED.in_app_enabled,
      push_enabled = EXCLUDED.push_enabled,
      language = EXCLUDED.language,
      quiet_hours_start = EXCLUDED.quiet_hours_start,
      quiet_hours_end = EXCLUDED.quiet_hours_end,
      max_daily_notifications = EXCLUDED.max_daily_notifications,
      min_hours_between_notifications = EXCLUDED.min_hours_between_notifications,
      preferred_breakfast_hour = EXCLUDED.preferred_breakfast_hour,
      preferred_lunch_hour = EXCLUDED.preferred_lunch_hour,
      preferred_dinner_hour = EXCLUDED.preferred_dinner_hour,
      motivational_enabled = EXCLUDED.motivational_enabled,
      weekly_summary_enabled = EXCLUDED.weekly_summary_enabled,
      exercise_reminders_enabled = EXCLUDED.exercise_reminders_enabled,
      meal_reminders_enabled = EXCLUDED.meal_reminders_enabled,
      disabled_categories = EXCLUDED.disabled_categories,
      updated_at = now()
    RETURNING *
  `) as Record<string, unknown>[];

  return mapPrefsRow(rows[0]);
}

export async function listUserNotifications(
  userId: string,
  limit = 25
): Promise<{ notifications: StoredNotification[]; unreadCount: number }> {
  await ensureNotificationTables();
  const safeLimit = Math.min(50, Math.max(1, limit));
  const [rows, countRows] = await Promise.all([
    neonSql`
      SELECT * FROM mizan_notifications
      WHERE user_id = ${userId}::uuid
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    ` as Promise<Record<string, unknown>[]>,
    neonSql`
      SELECT count(*)::int AS unread_count
      FROM mizan_notifications
      WHERE user_id = ${userId}::uuid AND read_at IS NULL
    ` as Promise<Record<string, unknown>[]>,
  ]);

  return {
    notifications: rows.map(mapNotificationRow),
    unreadCount: Number(countRows[0]?.unread_count ?? 0),
  };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
  clicked = false
): Promise<boolean> {
  await ensureNotificationTables();
  const rows = (await neonSql`
    UPDATE mizan_notifications
    SET
      read_at = COALESCE(read_at, now()),
      clicked_at = CASE WHEN ${clicked} THEN COALESCE(clicked_at, now()) ELSE clicked_at END
    WHERE id = ${notificationId}::uuid AND user_id = ${userId}::uuid
    RETURNING id
  `) as Record<string, unknown>[];
  return rows.length > 0;
}

export async function markAllNotificationsRead(userId: string): Promise<number> {
  await ensureNotificationTables();
  const rows = (await neonSql`
    UPDATE mizan_notifications
    SET read_at = now()
    WHERE user_id = ${userId}::uuid AND read_at IS NULL
    RETURNING id
  `) as Record<string, unknown>[];
  return rows.length;
}

export async function upsertPushSubscription(
  userId: string,
  sub: PushSubscriptionInput,
  userAgent: string | null
): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!isValidPushEndpoint(sub.endpoint)) {
    return { ok: false, error: "Invalid push endpoint URL." };
  }
  await ensureNotificationTables();

  const platform = detectPlatformFromUserAgent(userAgent);
  const safeUa = (userAgent || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 180) || null;

  // Enforce max 5 active subscriptions per user to prevent abuse
  const activeRows = (await neonSql`
    SELECT id FROM mizan_push_subscriptions
    WHERE user_id = ${userId}::uuid AND active = true AND endpoint <> ${sub.endpoint}
    ORDER BY updated_at ASC
  `) as Record<string, unknown>[];

  if (activeRows.length >= 5) {
    const oldestId = String(activeRows[0].id);
    await neonSql`
      UPDATE mizan_push_subscriptions
      SET active = false, updated_at = now()
      WHERE id = ${oldestId}::uuid AND user_id = ${userId}::uuid
    `;
  }

  const rows = (await neonSql`
    INSERT INTO mizan_push_subscriptions (
      user_id, endpoint, p256dh, auth, user_agent, platform,
      active, failure_count, expired_at, updated_at
    ) VALUES (
      ${userId}::uuid, ${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth},
      ${safeUa}, ${platform}, true, 0, NULL, now()
    )
    ON CONFLICT (endpoint) DO UPDATE SET
      user_id = EXCLUDED.user_id,
      p256dh = EXCLUDED.p256dh,
      auth = EXCLUDED.auth,
      user_agent = EXCLUDED.user_agent,
      platform = EXCLUDED.platform,
      active = true,
      failure_count = 0,
      expired_at = NULL,
      updated_at = now()
    RETURNING id
  `) as Record<string, unknown>[];

  // Auto-enable push preference when user explicitly subscribes
  await upsertUserNotificationPreferences(userId, { pushEnabled: true });

  return { ok: true, id: rows[0] ? String(rows[0].id) : undefined };
}

export async function removePushSubscription(
  userId: string,
  endpoint?: string
): Promise<number> {
  await ensureNotificationTables();
  const rows = endpoint
    ? ((await neonSql`
        DELETE FROM mizan_push_subscriptions
        WHERE user_id = ${userId}::uuid AND endpoint = ${endpoint}
        RETURNING id
      `) as Record<string, unknown>[])
    : ((await neonSql`
        DELETE FROM mizan_push_subscriptions
        WHERE user_id = ${userId}::uuid
        RETURNING id
      `) as Record<string, unknown>[]);
  return rows.length;
}

export async function listUserPushSubscriptions(
  userId: string
): Promise<StoredPushSubscriptionSummary[]> {
  await ensureNotificationTables();
  const rows = (await neonSql`
    SELECT id, endpoint, platform, active, failure_count, last_success_at, expired_at, created_at
    FROM mizan_push_subscriptions
    WHERE user_id = ${userId}::uuid
    ORDER BY updated_at DESC
    LIMIT 10
  `) as Record<string, unknown>[];

  return rows.map((r) => {
    let endpointHost = "push-service";
    try {
      endpointHost = new URL(String(r.endpoint)).hostname;
    } catch {
      // ignore
    }
    return {
      id: String(r.id),
      platform: String(r.platform || "web"),
      active: Boolean(r.active),
      failureCount: Number(r.failure_count || 0),
      lastSuccessAt: r.last_success_at ? new Date(String(r.last_success_at)).toISOString() : null,
      expiredAt: r.expired_at ? new Date(String(r.expired_at)).toISOString() : null,
      createdAt: new Date(String(r.created_at)).toISOString(),
      endpointHost,
    };
  });
}

// Per-user in-memory throttle so opening dashboard/bell doesn't re-run evaluation every second
const lastEvalByUser = new Map<string, number>();

export async function evaluateAndDispatchForUser(
  userId: string,
  options?: {
    localeOverride?: NotificationLocale;
    allowAiCopy?: boolean;
    forceEvaluate?: boolean;
    requestId?: string;
    now?: Date;
  }
): Promise<{
  created: StoredNotification | null;
  pushSentCount: number;
  suppressedReasons: string[];
}> {
  const nowMs = Date.now();
  if (!options?.forceEvaluate) {
    const last = lastEvalByUser.get(userId) ?? 0;
    if (nowMs - last < 120_000) {
      return { created: null, pushSentCount: 0, suppressedReasons: ["eval_throttled"] };
    }
  }
  lastEvalByUser.set(userId, nowMs);

  await ensureNotificationTables();
  const prefs = await getUserNotificationPreferences(userId);
  if (options?.localeOverride && options.localeOverride !== prefs.language) {
    prefs.language = options.localeOverride;
  }

  if (!prefs.inAppEnabled && !prefs.pushEnabled) {
    return { created: null, pushSentCount: 0, suppressedReasons: ["all_channels_disabled"] };
  }

  const now = options?.now ?? new Date();
  let profile:
    | {
        timezone?: string | null;
        goal?: string | null;
        primarySport?: string | null;
        dailyCalorieTarget: number;
        dailyProteinTarget: number;
        dailyCarbsTarget: number;
        dailyFatTarget: number;
        updatedAt?: Date | null;
      }
    | undefined;

  try {
    const [p] = await db
      .select({
        timezone: userProfiles.timezone,
        goal: userProfiles.goal,
        primarySport: userProfiles.primarySport,
        dailyCalorieTarget: userProfiles.dailyCalorieTarget,
        dailyProteinTarget: userProfiles.dailyProteinTarget,
        dailyCarbsTarget: userProfiles.dailyCarbsTarget,
        dailyFatTarget: userProfiles.dailyFatTarget,
        updatedAt: userProfiles.updatedAt,
      })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    profile = p;
  } catch {
    // Resilient fallback if Production schema lags on 0001 columns (prevents silent 0-push failures!)
    const rows = (await neonSql`
      SELECT goal, daily_calorie_target, daily_protein_target, daily_carbs_target, daily_fat_target, updated_at
      FROM mizan_profiles
      WHERE user_id = ${userId}::uuid
      LIMIT 1
    `.catch(() => [])) as Record<string, unknown>[];
    if (rows[0]) {
      profile = {
        timezone: "Asia/Beirut",
        goal: rows[0].goal ? String(rows[0].goal) : "maintain",
        primarySport: "general_fitness",
        dailyCalorieTarget: Number(rows[0].daily_calorie_target ?? 2000),
        dailyProteinTarget: Number(rows[0].daily_protein_target ?? 130),
        dailyCarbsTarget: Number(rows[0].daily_carbs_target ?? 220),
        dailyFatTarget: Number(rows[0].daily_fat_target ?? 65),
        updatedAt: rows[0].updated_at ? new Date(String(rows[0].updated_at)) : null,
      };
    }
  }

  const tz = profile?.timezone ?? "Asia/Beirut";
  const todayDate = getLocalDateString(tz, now);
  const start14d = shiftDateString(todayDate, -13);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [recentMeals, recentActs, todaySummaryRows, recentNotifRows, userNameRows] = await Promise.all([
    db
      .select({
        mealType: meals.mealType,
        calories: meals.calories,
        protein: meals.protein,
        carbs: meals.carbs,
        fat: meals.fat,
        loggedDate: meals.loggedDate,
        createdAt: meals.createdAt,
      })
      .from(meals)
      .where(and(eq(meals.userId, userId), gte(meals.loggedDate, start14d)))
      .orderBy(desc(meals.createdAt))
      .catch(() => []),
    db
      .select({
        activityDate: dailyActivities.activityDate,
        category: dailyActivities.category,
        durationMinutes: dailyActivities.durationMinutes,
        isRecovery: dailyActivities.isRecovery,
        completedAt: dailyActivities.completedAt,
      })
      .from(dailyActivities)
      .where(and(eq(dailyActivities.userId, userId), gte(dailyActivities.activityDate, start14d)))
      .orderBy(desc(dailyActivities.completedAt))
      .catch(() => []),
    db
      .select({
        completedCount: dailyActivitySummaries.completedCount,
        totalGoals: dailyActivitySummaries.totalGoals,
      })
      .from(dailyActivitySummaries)
      .where(
        and(
          eq(dailyActivitySummaries.userId, userId),
          eq(dailyActivitySummaries.activityDate, todayDate)
        )
      )
      .limit(1)
      .catch(() => []),
    (neonSql`
      SELECT id, category, dedupe_key, created_at, read_at, clicked_at, title
      FROM mizan_notifications
      WHERE user_id = ${userId}::uuid AND created_at >= ${sevenDaysAgo.toISOString()}::timestamptz
      ORDER BY created_at DESC
      LIMIT 40
    `.catch(() => [])) as Promise<Record<string, unknown>[]>,
    db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .catch(() => []),
  ]);

  const recentNotifications7d: RecentNotificationRecord[] = recentNotifRows.map((r) => ({
    id: String(r.id),
    category: String(r.category) as NotificationCategory,
    dedupeKey: String(r.dedupe_key),
    createdAt: String(r.created_at),
    readAt: r.read_at ? String(r.read_at) : null,
    clickedAt: r.clicked_at ? String(r.clicked_at) : null,
  }));

  const evaluation = evaluateSmartNotifications({
    userId,
    userName: userNameRows[0]?.name ?? null,
    now,
    timezone: tz,
    preferences: prefs,
    goal: profile?.goal ?? "maintain",
    primarySport: profile?.primarySport ?? "general_fitness",
    targets: {
      calories: profile?.dailyCalorieTarget ?? 2000,
      protein: profile?.dailyProteinTarget ?? 130,
      carbs: profile?.dailyCarbsTarget ?? 220,
      fat: profile?.dailyFatTarget ?? 65,
    },
    todayMeals: recentMeals.filter((m) => m.loggedDate === todayDate),
    recentMeals14d: recentMeals,
    todayActivities: recentActs.filter((a) => a.activityDate === todayDate),
    recentActivities14d: recentActs,
    dailyGoalsCompletedCount: todaySummaryRows[0]?.completedCount ?? 0,
    dailyGoalsTotal: todaySummaryRows[0]?.totalGoals ?? 4,
    recentNotifications7d,
    lastAppEngagementAt: profile?.updatedAt ?? null,
  });

  if (!evaluation.selected) {
    return {
      created: null,
      pushSentCount: 0,
      suppressedReasons: evaluation.suppressedReasons,
    };
  }

  const candidate = evaluation.selected;
  let finalTitle = candidate.title;
  let finalBody = candidate.body;
  let aiGenerated = false;

  if (options?.allowAiCopy && candidate.requiresAiEnhancement) {
    const aiCopy = await enhanceNotificationWithAI(candidate, {
      locale: prefs.language,
      goal: profile?.goal ?? "maintain",
      recentTitles: recentNotifRows.map((r) => String(r.title || "")),
      requestId: options.requestId,
    });
    finalTitle = aiCopy.title;
    finalBody = aiCopy.body;
    aiGenerated = aiCopy.aiGenerated;
  }

  // Idempotent insert via UNIQUE (user_id, dedupe_key)
  const inserted = (await neonSql`
    INSERT INTO mizan_notifications (
      user_id, category, priority, title, body, action_url,
      dedupe_key, reason_code, ai_generated
    ) VALUES (
      ${userId}::uuid, ${candidate.category}, ${candidate.priority},
      ${finalTitle}, ${finalBody}, ${candidate.actionUrl},
      ${candidate.dedupeKey}, ${candidate.reasonCode}, ${aiGenerated}
    )
    ON CONFLICT (user_id, dedupe_key) DO NOTHING
    RETURNING *
  `) as Record<string, unknown>[];

  if (inserted.length === 0) {
    return {
      created: null,
      pushSentCount: 0,
      suppressedReasons: ["idempotent_db_dedupe"],
    };
  }

  const created = mapNotificationRow(inserted[0]);

  if (prefs.inAppEnabled) {
    await neonSql`
      INSERT INTO mizan_notification_deliveries (
        notification_id, user_id, channel, status, http_status, attempts
      ) VALUES (
        ${created.id}::uuid, ${userId}::uuid, 'in_app', 'delivered', 200, 1
      )
    `;
  }

  let pushSentCount = 0;
  if (prefs.pushEnabled && getVapidConfig().configured) {
    pushSentCount = await deliverPushForNotification(created, candidate.safePushBody, prefs.language);
  }

  return {
    created,
    pushSentCount,
    suppressedReasons: evaluation.suppressedReasons,
  };
}

export async function deliverPushForNotificationDetailed(
  notification: StoredNotification,
  safePushBody: string,
  locale: NotificationLocale
): Promise<{
  sentCount: number;
  activeSubscriptions: number;
  lastHttpStatus: number | null;
  lastError: string | null;
}> {
  await ensureNotificationTables();
  const subs = (await neonSql`
    SELECT id, endpoint, p256dh, auth, failure_count
    FROM mizan_push_subscriptions
    WHERE user_id = ${notification.userId}::uuid AND active = true
  `) as Record<string, unknown>[];

  let sent = 0;
  let lastHttpStatus: number | null = null;
  let lastError: string | null = null;

  for (const sub of subs) {
    const subId = String(sub.id);
    const outcome = await sendWebPushNotification(
      {
        endpoint: String(sub.endpoint),
        keys: { p256dh: String(sub.p256dh), auth: String(sub.auth) },
      },
      {
        title: notification.title,
        body: safePushBody,
        url: notification.actionUrl,
        category: notification.category,
        notificationId: notification.id,
        lang: locale,
        dir: locale === "ar" ? "rtl" : "ltr",
        tag: `mizanak-${notification.category}`,
      }
    );

    lastHttpStatus = outcome.statusCode || null;
    if (outcome.ok) {
      sent++;
      await Promise.all([
        neonSql`
          UPDATE mizan_push_subscriptions
          SET last_success_at = now(), failure_count = 0, updated_at = now()
          WHERE id = ${subId}::uuid
        `,
        neonSql`
          INSERT INTO mizan_notification_deliveries (
            notification_id, user_id, subscription_id, channel, status, http_status, attempts
          ) VALUES (
            ${notification.id}::uuid, ${notification.userId}::uuid, ${subId}::uuid,
            'web_push', 'delivered', ${outcome.statusCode}, ${outcome.attempts}
          )
        `,
      ]);
    } else {
      lastError = outcome.error || `HTTP ${outcome.statusCode}`;
      const nextFailures = Number(sub.failure_count || 0) + 1;
      const shouldDeactivate = outcome.expired || nextFailures >= 5;
      await Promise.all([
        neonSql`
          UPDATE mizan_push_subscriptions
          SET
            failure_count = ${nextFailures},
            active = ${!shouldDeactivate},
            expired_at = CASE WHEN ${shouldDeactivate} THEN now() ELSE expired_at END,
            updated_at = now()
          WHERE id = ${subId}::uuid
        `,
        neonSql`
          INSERT INTO mizan_notification_deliveries (
            notification_id, user_id, subscription_id, channel, status, http_status, error_message, attempts
          ) VALUES (
            ${notification.id}::uuid, ${notification.userId}::uuid, ${subId}::uuid,
            'web_push', ${outcome.expired ? "expired" : "failed"},
            ${outcome.statusCode || null}, ${(outcome.error || "Push failed").slice(0, 200)},
            ${outcome.attempts}
          )
        `,
      ]);
    }
  }
  return {
    sentCount: sent,
    activeSubscriptions: subs.length,
    lastHttpStatus,
    lastError,
  };
}

export async function deliverPushForNotification(
  notification: StoredNotification,
  safePushBody: string,
  locale: NotificationLocale
): Promise<number> {
  const res = await deliverPushForNotificationDetailed(notification, safePushBody, locale);
  return res.sentCount;
}

/**
 * Scheduled batch dispatch (bounded to 100 active users per invocation for serverless safety).
 */
export async function runScheduledNotificationBatch(options?: {
  limit?: number;
  allowAiCopy?: boolean;
  requestId?: string;
}): Promise<{ evaluatedUsers: number; notificationsCreated: number; pushDelivered: number }> {
  await ensureNotificationTables();
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const userRows = await db
    .select({ id: users.id })
    .from(users)
    .orderBy(desc(users.updatedAt))
    .limit(limit);

  let notificationsCreated = 0;
  let pushDelivered = 0;
  for (const u of userRows) {
    try {
      const r = await evaluateAndDispatchForUser(u.id, {
        allowAiCopy: options?.allowAiCopy ?? false,
        forceEvaluate: true,
        requestId: options?.requestId,
      });
      if (r.created) notificationsCreated++;
      pushDelivered += r.pushSentCount;
    } catch (err) {
      logEvent("warn", "notification_batch_user_error", {
        requestId: options?.requestId,
        reason: err instanceof Error ? err.message : "unknown",
      });
    }
  }
  return { evaluatedUsers: userRows.length, notificationsCreated, pushDelivered };
}

/**
 * Feature 12 — Privacy-safe Admin Notification Stats & Health Telemetry (zero PII).
 */
export async function getAdminNotificationStats(days = 7) {
  await ensureNotificationTables();
  const safeDays = Math.min(90, Math.max(1, days));
  const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000).toISOString();

  const [deliverySummary, categoryCounts, subStats, recentFailures, frequencyAlerts] =
    await Promise.all([
      neonSql`
        SELECT channel, status, count(*)::int AS count
        FROM mizan_notification_deliveries
        WHERE created_at >= ${since}::timestamptz
        GROUP BY channel, status
      ` as Promise<Record<string, unknown>[]>,
      neonSql`
        SELECT category, count(*)::int AS count,
               count(*) FILTER (WHERE read_at IS NOT NULL)::int AS read_count
        FROM mizan_notifications
        WHERE created_at >= ${since}::timestamptz
        GROUP BY category
        ORDER BY count DESC
      ` as Promise<Record<string, unknown>[]>,
      neonSql`
        SELECT
          count(*) FILTER (WHERE active = true)::int AS active_subs,
          count(*) FILTER (WHERE active = false OR expired_at IS NOT NULL)::int AS expired_subs,
          count(DISTINCT user_id) FILTER (WHERE active = true)::int AS subscribed_users
        FROM mizan_push_subscriptions
      ` as Promise<Record<string, unknown>[]>,
      neonSql`
        SELECT id, channel, status, http_status, error_message, attempts, created_at
        FROM mizan_notification_deliveries
        WHERE status IN ('failed', 'expired') AND created_at >= ${since}::timestamptz
        ORDER BY created_at DESC
        LIMIT 25
      ` as Promise<Record<string, unknown>[]>,
      neonSql`
        SELECT user_id, count(*)::int AS sent_24h
        FROM mizan_notifications
        WHERE created_at >= now() - interval '24 hours'
        GROUP BY user_id
        HAVING count(*) > 6
        LIMIT 10
      ` as Promise<Record<string, unknown>[]>,
    ]);

  const totalDeliveries = deliverySummary.reduce((s, r) => s + Number(r.count || 0), 0);
  const failedDeliveries = deliverySummary
    .filter((r) => r.status === "failed" || r.status === "expired")
    .reduce((s, r) => s + Number(r.count || 0), 0);

  return {
    days: safeDays,
    engineHealth: {
      vapidConfigured: getVapidConfig().configured,
      activeSubscriptions: Number(subStats[0]?.active_subs ?? 0),
      expiredSubscriptions: Number(subStats[0]?.expired_subs ?? 0),
      subscribedUsers: Number(subStats[0]?.subscribed_users ?? 0),
      totalDeliveries,
      failedDeliveries,
      failureRatePct:
        totalDeliveries > 0 ? Math.round((failedDeliveries / totalDeliveries) * 1000) / 10 : 0,
      unexpectedFrequencyUsers: frequencyAlerts.map((f) => ({
        userHash: createHash("sha256").update(String(f.user_id)).digest("hex").slice(0, 12),
        sent24h: Number(f.sent_24h || 0),
      })),
    },
    deliverySummary: deliverySummary.map((r) => ({
      channel: String(r.channel),
      status: String(r.status),
      count: Number(r.count || 0),
    })),
    categories: categoryCounts.map((r) => ({
      category: String(r.category),
      count: Number(r.count || 0),
      readCount: Number(r.read_count || 0),
    })),
    recentFailures: recentFailures.map((r) => ({
      id: String(r.id),
      channel: String(r.channel),
      status: String(r.status),
      httpStatus: r.http_status !== null ? Number(r.http_status) : null,
      errorMessage: r.error_message ? String(r.error_message) : null,
      attempts: Number(r.attempts || 1),
      createdAt: new Date(String(r.created_at)).toISOString(),
    })),
  };
}

/**
 * Feature 12 — Admin Approved System-Wide Announcement (RBAC + Audit Logged + Idempotent).
 */
export async function sendSystemAnnouncement(params: {
  adminUserId: string;
  titleAr: string;
  bodyAr: string;
  titleEn: string;
  bodyEn: string;
  actionUrl?: string;
  announcementKey: string;
}): Promise<{ recipientCount: number }> {
  await ensureNotificationTables();
  const safeUrl =
    params.actionUrl && params.actionUrl.startsWith("/") ? params.actionUrl.slice(0, 120) : "/";
  const dedupeKey = `account_system:announcement:${params.announcementKey.slice(0, 80)}`;

  const userRows = (await neonSql`
    SELECT u.id, COALESCE(p.language, 'ar') AS language
    FROM mizan_users u
    LEFT JOIN mizan_notification_preferences p ON p.user_id = u.id
    LIMIT 1000
  `) as Record<string, unknown>[];

  let recipientCount = 0;
  for (const u of userRows) {
    const uid = String(u.id);
    const isEn = u.language === "en";
    const title = isEn ? params.titleEn : params.titleAr;
    const body = isEn ? params.bodyEn : params.bodyAr;

    const inserted = (await neonSql`
      INSERT INTO mizan_notifications (
        user_id, category, priority, title, body, action_url,
        dedupe_key, reason_code, ai_generated
      ) VALUES (
        ${uid}::uuid, 'account_system', 'high',
        ${title}, ${body}, ${safeUrl},
        ${dedupeKey}, 'admin_announcement', false
      )
      ON CONFLICT (user_id, dedupe_key) DO NOTHING
      RETURNING id
    `) as Record<string, unknown>[];

    if (inserted.length > 0) {
      recipientCount++;
      const notifId = String(inserted[0].id);
      await neonSql`
        INSERT INTO mizan_notification_deliveries (
          notification_id, user_id, channel, status, http_status, attempts
        ) VALUES (
          ${notifId}::uuid, ${uid}::uuid, 'in_app', 'delivered', 200, 1
        )
      `.catch(() => {});

      // Also deliver live Web Push to subscribed user devices!
      if (getVapidConfig().configured) {
        await deliverPushForNotification(
          {
            id: notifId,
            userId: uid,
            category: "account_system",
            priority: "high",
            title,
            body,
            actionUrl: safeUrl,
            dedupeKey,
            reasonCode: "admin_announcement",
            aiGenerated: false,
            readAt: null,
            clickedAt: null,
            createdAt: new Date().toISOString(),
          },
          body,
          isEn ? "en" : "ar"
        ).catch(() => 0);
      }
    }
  }

  logEvent("info", "admin_system_announcement_sent", {
    adminUserId: params.adminUserId,
    announcementKey: params.announcementKey,
    recipientCount,
  });

  return { recipientCount };
}
