import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { db } from "@/db";
import { conversations, messages, userProfiles, meals, guestSessions } from "@/db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { getOrCreateGuestSession, MAX_GUEST_MESSAGES } from "@/lib/auth/guest";
import { runNutritionOrchestrator } from "@/lib/ai/orchestrator";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import { verifySameOrigin } from "@/lib/security/csrf";
import { logEvent } from "@/lib/security/logger";

const chatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.string().uuid().optional().nullable(),
  locale: z.enum(["ar", "en"]).default("ar"),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(req: Request) {
  const requestId = randomUUID();
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  const ip = getClientIp(req);
  const rlKey = user ? `chat:u:${user.id}` : `chat:ip:${ip}`;
  const rl = await checkRateLimitDistributed(rlKey, user ? 30 : 12, 60 * 1000);

  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await req.json();
    const parsed = chatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid message payload." }, { status: 400 });
    }

    const { message, locale } = parsed.data;
    const todayDate = parsed.data.localDate || new Date().toISOString().slice(0, 10);
    let conversationId = parsed.data.conversationId || null;
    let guestRemaining: number | null = null;
    let guestSessionId: string | null = null;

    // Guest Mode Atomic Server-Side Enforcement (Prevents TOCTOU race condition)
    if (!user) {
      const guest = await getOrCreateGuestSession();
      guestSessionId = guest.id;

      const [updatedGuest] = await db
        .update(guestSessions)
        .set({ messageCount: sql`${guestSessions.messageCount} + 1` })
        .where(
          and(
            eq(guestSessions.id, guest.id),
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
          { status: 402 }
        );
      }

      guestRemaining = Math.max(0, MAX_GUEST_MESSAGES - updatedGuest.messageCount);
    }

    // Resolve or create conversation with strict ownership verification
    if (conversationId) {
      const [existingConv] = await db
        .select()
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
        return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
      }
    } else {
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

    // Load LATEST 12 messages (ordered chronologically for Gemini)
    const recentMessages = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(desc(messages.createdAt))
      .limit(12);
    const prevMessages = recentMessages.reverse();

    // Save user message
    const [savedUserMsg] = await db
      .insert(messages)
      .values({
        conversationId,
        role: "user",
        content: message,
      })
      .returning();

    // Load user profile & today's verified totals
    let profile = null;
    let todayTotals = { calories: 0, protein: 0, carbs: 0, fat: 0, mealCount: 0 };

    if (user) {
      const [p] = await db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, user.id))
        .limit(1);
      profile = p ?? null;

      const [agg] = await db
        .select({
          calories: sql<number>`COALESCE(SUM(${meals.calories}), 0)::real`,
          protein: sql<number>`COALESCE(SUM(${meals.protein}), 0)::real`,
          carbs: sql<number>`COALESCE(SUM(${meals.carbs}), 0)::real`,
          fat: sql<number>`COALESCE(SUM(${meals.fat}), 0)::real`,
          mealCount: sql<number>`COUNT(*)::int`,
        })
        .from(meals)
        .where(and(eq(meals.userId, user.id), eq(meals.loggedDate, todayDate)));

      if (agg) {
        todayTotals = {
          calories: Math.round(Number(agg.calories || 0)),
          protein: Math.round(Number(agg.protein || 0)),
          carbs: Math.round(Number(agg.carbs || 0)),
          fat: Math.round(Number(agg.fat || 0)),
          mealCount: Number(agg.mealCount || 0),
        };
      }
    }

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
      requestId,
    });

    // Save assistant message
    const [savedAssistantMsg] = await db
      .insert(messages)
      .values({
        conversationId,
        role: "assistant",
        content: aiOut.reply,
        structuredCard: aiOut.structuredCard,
      })
      .returning();

    await db
      .update(conversations)
      .set({ updatedAt: new Date() })
      .where(eq(conversations.id, conversationId));

    return NextResponse.json({
      conversationId,
      userMessage: savedUserMsg,
      assistantMessage: savedAssistantMsg,
      guestRemaining,
      errorCode: aiOut.errorCode ?? null,
    });
  } catch (err) {
    logEvent("error", "chat_route_exception", { requestId, error: String(err) });
    return NextResponse.json({ error: "Failed to process chat request." }, { status: 500 });
  }
}