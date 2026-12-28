import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { db } from "@/db";
import {
  conversations,
  messages,
  userProfiles,
  meals,
  guestSessions,
  dailyActivities,
  dailyActivitySummaries,
} from "@/db/schema";
import { eq, and, desc, isNull, gt, gte, sql } from "drizzle-orm";
import { computeStreakStats, shiftDateString } from "@/lib/activity/activity-engine";
import { getCurrentUser } from "@/lib/auth/session";
import { getOrCreateGuestSession, MAX_GUEST_MESSAGES } from "@/lib/auth/guest";
import { runNutritionOrchestrator } from "@/lib/ai/orchestrator";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import { verifySameOrigin } from "@/lib/security/csrf";
import { logEvent } from "@/lib/security/logger";

export const maxDuration = 60;

const inflightChatRequests = new Set<string>();

const chatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.string().uuid().optional().nullable(),
  locale: z.enum(["ar", "en"]).default("ar"),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function POST(req: Request) {
  const requestId = randomUUID();
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }

  const user = await getCurrentUser();
  const ip = getClientIp(req);
  const rlKey = user ? `chat:u:${user.id}` : `chat:ip:${ip}`;
  const rl = await checkRateLimitDistributed(rlKey, user ? 30 : 12, 60 * 1000);

  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a moment." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid message payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid message payload." }, { status: 400, headers: NO_STORE });
  }

  const dedupKey = `${user ? `u:${user.id}` : `ip:${ip}`}:${parsed.data.message.slice(0, 120)}`;
  if (inflightChatRequests.has(dedupKey)) {
    return NextResponse.json(
      { error: "A matching request is already being processed." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": "3" } }
    );
  }
  inflightChatRequests.add(dedupKey);

  try {
    const { message, locale } = parsed.data;
    const todayDate = parsed.data.localDate || new Date().toISOString().slice(0, 10);
    let conversationId = parsed.data.conversationId || null;
    let guestRemaining: number | null = null;
    let guestSessionId: string | null = null;
    let guestCharged = false;

    if (!user) {
      const guest = await getOrCreateGuestSession();
      guestSessionId = guest.id;
    }

    // 1. Verify existing conversation ownership BEFORE consuming guest quota (fixes F-002 premature burn)
    if (conversationId) {
      const [existingConv] = await db
        .select({ id: conversations.id })
        .from(conversations)
        .where(
          user
            ? and(eq(conversations.id, conversationId), eq(conversations.userId, user.id))
            : and(
                eq(conversations.id, conversationId),
                eq(conversations.guestSessionId, guestSessionId!)
              )
        )
        .limit(1);

      if (!existingConv) {
        return NextResponse.json(
          { error: "Conversation not found." },
          { status: 404, headers: NO_STORE }
        );
      }
    }

    // 2. Guest Mode Atomic Server-Side Enforcement (Prevents TOCTOU race & rejects claimed/expired)
    if (!user && guestSessionId) {
      const [updatedGuest] = await db
        .update(guestSessions)
        .set({ messageCount: sql`${guestSessions.messageCount} + 1` })
        .where(
          and(
            eq(guestSessions.id, guestSessionId),
            isNull(guestSessions.claimedByUserId),
            gt(guestSessions.expiresAt, new Date()),
            sql`${guestSessions.messageCount} < ${MAX_GUEST_MESSAGES}`
          )
        )
        .returning();

      if (!updatedGuest) {
        return NextResponse.json(
          {
            requiresAuth: true,
            guestRemaining: 0,
            error:
              locale === "ar"
                ? "وصلت للحد المجاني للزوار (3 أسئلة). سجّل الدخول مجاناً لحفظ محادثتك ومتابعة يومك!"
                : "You've reached the 3 free guest messages. Sign in for free to keep your conversation and track your daily goals!",
          },
          { status: 402, headers: NO_STORE }
        );
      }

      guestCharged = true;
      guestRemaining = Math.max(0, MAX_GUEST_MESSAGES - updatedGuest.messageCount);
    }

    // Create conversation if new
    if (!conversationId) {
      const title = message.slice(0, 50);
      const [createdConv] = await db
        .insert(conversations)
        .values({
          userId: user?.id ?? null,
          guestSessionId: user ? null : guestSessionId,
          title,
        })
        .returning();
      conversationId = createdConv.id;
    }

    // Parallelize pre-AI DB reads/writes to cut sequential Neon HTTP RTTs down to 1
    const summarySince = shiftDateString(todayDate, -60);
    const [recentMessages, savedUserRows, profileRows, mealAggRows, todayActivityRows, activitySummaryRows] =
      await Promise.all([
        db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, conversationId))
          .orderBy(desc(messages.createdAt), desc(messages.id))
          .limit(12),
        db
          .insert(messages)
          .values({
            conversationId,
            role: "user",
            content: message,
          })
          .returning(),
        user
          ? db
              .select()
              .from(userProfiles)
              .where(eq(userProfiles.userId, user.id))
              .limit(1)
          : Promise.resolve([]),
        user
          ? db
              .select({
                calories: sql<number>`COALESCE(SUM(${meals.calories}), 0)::real`,
                protein: sql<number>`COALESCE(SUM(${meals.protein}), 0)::real`,
                carbs: sql<number>`COALESCE(SUM(${meals.carbs}), 0)::real`,
                fat: sql<number>`COALESCE(SUM(${meals.fat}), 0)::real`,
                mealCount: sql<number>`COUNT(*)::int`,
              })
              .from(meals)
              .where(and(eq(meals.userId, user.id), eq(meals.loggedDate, todayDate)))
          : Promise.resolve([]),
        user
          ? db
              .select()
              .from(dailyActivities)
              .where(
                and(
                  eq(dailyActivities.userId, user.id),
                  eq(dailyActivities.activityDate, todayDate)
                )
              )
          : Promise.resolve([]),
        user
          ? db
              .select()
              .from(dailyActivitySummaries)
              .where(
                and(
                  eq(dailyActivitySummaries.userId, user.id),
                  gte(dailyActivitySummaries.activityDate, summarySince)
                )
              )
          : Promise.resolve([]),
      ]);

    const prevMessages = recentMessages.reverse();
    const savedUserMsg = savedUserRows[0];
    const profile = profileRows[0] ?? null;
    const agg = mealAggRows[0];
    const todayTotals = agg
      ? {
          calories: Math.round(Number(agg.calories || 0)),
          protein: Math.round(Number(agg.protein || 0)),
          carbs: Math.round(Number(agg.carbs || 0)),
          fat: Math.round(Number(agg.fat || 0)),
          mealCount: Number(agg.mealCount || 0),
        }
      : { calories: 0, protein: 0, carbs: 0, fat: 0, mealCount: 0 };

    const activityContext = user
      ? (() => {
          const streak = computeStreakStats(
            activitySummaryRows.map((s) => ({
              activityDate: s.activityDate,
              completedCategories: Array.isArray(s.completedCategories)
                ? (s.completedCategories as string[])
                : [],
              completedCount: s.completedCount,
              totalGoals: s.totalGoals,
              completionPct: s.completionPct,
              allGoalsCompleted: s.allGoalsCompleted,
              qualifiesForStreak: s.qualifiesForStreak,
              isRecoveryDay: s.isRecoveryDay,
            })),
            todayDate,
            7
          );
          return {
            date: todayDate,
            completedCount: Math.min(4, new Set(todayActivityRows.map((a) => a.category)).size),
            totalGoals: 4,
            currentStreak: streak.currentStreak,
            longestStreak: streak.longestStreak,
            completedToday: todayActivityRows.map((a) => ({
              category: a.category,
              activityType: a.activityType,
              durationMinutes: a.durationMinutes,
              intensity: a.intensity,
              isRecovery: a.isRecovery,
            })),
          };
        })()
      : null;

    // Call AI Orchestrator
    const aiOut = await runNutritionOrchestrator({
      userMessage: message,
      locale,
      history: prevMessages.map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      })),
      profile,
      todayTotals,
      activityContext,
      requestId,
    });

    // Refund guest quota if upstream AI errored so guests aren't penalized for service errors
    if (guestCharged && guestSessionId && aiOut.errorCode) {
      const [refunded] = await db
        .update(guestSessions)
        .set({ messageCount: sql`GREATEST(0, ${guestSessions.messageCount} - 1)` })
        .where(eq(guestSessions.id, guestSessionId))
        .returning();
      if (refunded) {
        guestRemaining = Math.max(0, MAX_GUEST_MESSAGES - refunded.messageCount);
      }
    }

    // Save assistant message & update conversation timestamp in parallel
    const [[savedAssistantMsg]] = await Promise.all([
      db
        .insert(messages)
        .values({
          conversationId,
          role: "assistant",
          content: aiOut.reply,
          structuredCard: aiOut.structuredCard,
        })
        .returning(),
      db
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, conversationId)),
    ]);

    return NextResponse.json(
      {
        conversationId,
        userMessage: savedUserMsg,
        assistantMessage: savedAssistantMsg,
        guestRemaining,
        errorCode: aiOut.errorCode ?? null,
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    logEvent("error", "chat_route_exception", { requestId, error: String(err) });
    return NextResponse.json(
      { error: "Failed to process chat request." },
      { status: 500, headers: NO_STORE }
    );
  } finally {
    inflightChatRequests.delete(dedupKey);
  }
}
