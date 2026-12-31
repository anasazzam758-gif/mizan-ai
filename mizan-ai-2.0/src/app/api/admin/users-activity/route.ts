import { NextResponse } from "next/server";
import { sql as neonSql } from "@/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";

const NO_STORE = { "Cache-Control": "no-store, private" };

export interface AdminUserActivityRow {
  id: string;
  name: string;
  role: string;
  createdAt: string;
  lastActiveAt: string | null;
  conversationsCount: number;
  messagesCount: number;
  mealsCount: number;
  activitiesCount: number;
  reportsCount: number;
  activeDays30d: number;
  estimatedMinutes: number;
  pushEnabled: boolean;
  featuresUsed: string[];
}

/**
 * Privacy-respecting Admin User Engagement & Activity Overview.
 * Exposes ONLY aggregate operational engagement metrics (name, role, last active,
 * feature usage counts, active days, estimated time on site) — NEVER exposes private
 * chat contents, medical/health conditions, password hashes, or sensitive profile data.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`admin:users-act:u:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const [
      userRows,
      convAgg,
      mealAgg,
      actAgg,
      reportAgg,
      pushAgg,
    ] = await Promise.all([
      neonSql`
        SELECT id::text AS id, name, COALESCE(role, 'USER') AS role, created_at, updated_at
        FROM mizan_users
        ORDER BY updated_at DESC
        LIMIT 100
      ` as Promise<Record<string, unknown>[]>,
      (neonSql`
        SELECT
          c.user_id::text AS user_id,
          COUNT(DISTINCT c.id)::int AS conv_count,
          COUNT(m.id)::int AS msg_count,
          MAX(COALESCE(m.created_at, c.updated_at)) AS last_chat_at,
          COUNT(DISTINCT DATE(COALESCE(m.created_at, c.updated_at)))::int AS chat_days
        FROM mizan_conversations c
        LEFT JOIN mizan_messages m ON m.conversation_id = c.id
        WHERE c.user_id IS NOT NULL
        GROUP BY c.user_id
      `.catch(() => [])) as Promise<Record<string, unknown>[]>,
      (neonSql`
        SELECT
          user_id::text AS user_id,
          COUNT(*)::int AS meals_count,
          MAX(created_at) AS last_meal_at,
          COUNT(DISTINCT logged_date) FILTER (WHERE created_at >= now() - interval '30 days')::int AS meal_days_30d
        FROM mizan_meals
        GROUP BY user_id
      `.catch(() => [])) as Promise<Record<string, unknown>[]>,
      (neonSql`
        SELECT
          user_id::text AS user_id,
          COUNT(*)::int AS acts_count,
          MAX(completed_at) AS last_act_at,
          COUNT(DISTINCT activity_date) FILTER (WHERE completed_at >= now() - interval '30 days')::int AS act_days_30d
        FROM mizan_daily_activities
        GROUP BY user_id
      `.catch(() => [])) as Promise<Record<string, unknown>[]>,
      (neonSql`
        SELECT user_id::text AS user_id, COUNT(*)::int AS reports_count
        FROM mizan_user_reports
        WHERE user_id IS NOT NULL
        GROUP BY user_id
      `.catch(() => [])) as Promise<Record<string, unknown>[]>,
      (neonSql`
        SELECT user_id::text AS user_id, COUNT(*) FILTER (WHERE active = true)::int AS active_push
        FROM mizan_push_subscriptions
        GROUP BY user_id
      `.catch(() => [])) as Promise<Record<string, unknown>[]>,
    ]);

    const convMap = new Map(convAgg.map((r) => [String(r.user_id), r]));
    const mealMap = new Map(mealAgg.map((r) => [String(r.user_id), r]));
    const actMap = new Map(actAgg.map((r) => [String(r.user_id), r]));
    const repMap = new Map(reportAgg.map((r) => [String(r.user_id), r]));
    const pushMap = new Map(pushAgg.map((r) => [String(r.user_id), r]));

    const usersActivity: AdminUserActivityRow[] = userRows.map((u) => {
      const uid = String(u.id);
      const c = convMap.get(uid);
      const m = mealMap.get(uid);
      const a = actMap.get(uid);
      const r = repMap.get(uid);
      const p = pushMap.get(uid);

      const conversationsCount = Number(c?.conv_count || 0);
      const messagesCount = Number(c?.msg_count || 0);
      const mealsCount = Number(m?.meals_count || 0);
      const activitiesCount = Number(a?.acts_count || 0);
      const reportsCount = Number(r?.reports_count || 0);
      const pushEnabled = Number(p?.active_push || 0) > 0;

      const timestamps = [
        u.updated_at,
        c?.last_chat_at,
        m?.last_meal_at,
        a?.last_act_at,
      ]
        .filter(Boolean)
        .map((t) => new Date(String(t)).getTime())
        .filter((ms) => Number.isFinite(ms));

      const lastActiveAt =
        timestamps.length > 0 ? new Date(Math.max(...timestamps)).toISOString() : null;

      const activeDays30d = Math.min(
        30,
        Math.max(
          Number(c?.chat_days || 0),
          Number(m?.meal_days_30d || 0),
          Number(a?.act_days_30d || 0)
        )
      );

      // Transparent engagement time estimate derived strictly from recorded actions
      // (~1.5 min per AI chat turn + ~1.5 min per logged meal + ~1 min per logged workout)
      const estimatedMinutes = Math.round(
        messagesCount * 1.5 + mealsCount * 1.5 + activitiesCount * 1
      );

      const featuresUsed: string[] = [];
      if (conversationsCount > 0) featuresUsed.push("المحادثة الذكية");
      if (mealsCount > 0) featuresUsed.push("تسجيل الوجبات");
      if (activitiesCount > 0) featuresUsed.push("النشاط والشعلة");
      if (reportsCount > 0) featuresUsed.push("بلاغات/آراء");
      if (pushEnabled) featuresUsed.push("إشعارات الهاتف");

      return {
        id: uid,
        name: String(u.name || "مستخدم"),
        role: String(u.role || "USER"),
        createdAt: new Date(String(u.created_at)).toISOString(),
        lastActiveAt,
        conversationsCount,
        messagesCount,
        mealsCount,
        activitiesCount,
        reportsCount,
        activeDays30d,
        estimatedMinutes,
        pushEnabled,
        featuresUsed,
      };
    });

    // Sort by most recently active first
    usersActivity.sort((a, b) => {
      const aMs = a.lastActiveAt ? new Date(a.lastActiveAt).getTime() : 0;
      const bMs = b.lastActiveAt ? new Date(b.lastActiveAt).getTime() : 0;
      return bMs - aMs;
    });

    return NextResponse.json({ users: usersActivity }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to load user activity overview." },
      { status: 500, headers: NO_STORE }
    );
  }
}
