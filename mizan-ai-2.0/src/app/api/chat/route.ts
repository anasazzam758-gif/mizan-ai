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
import {
  runNutritionOrchestrator,
  type PendingFoodConfirmation,
  type PendingFoodInvestigation,
} from "@/lib/ai/orchestrator";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import { verifySameOrigin } from "@/lib/security/csrf";
import { logEvent } from "@/lib/security/logger";
import { recordAppError } from "@/lib/monitoring/error-tracker";
import { listUserUsualMeals } from "@/lib/nutrition/usual-meals";

export const maxDuration = 60;

const inflightChatRequests = new Set<string>();

const imageAttachmentSchema = z.object({
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  base64Data: z.string().min(64).max(5_600_000),
});

const chatSchema = z
  .object({
    message: z.string().trim().max(2000).default(""),
    conversationId: z.string().uuid().optional().nullable(),
    locale: z.enum(["ar", "en"]).default("ar"),
    localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    image: imageAttachmentSchema.optional().nullable(),
  })
  .refine((v) => v.message.length > 0 || Boolean(v.image), {
    message: "Message or meal photo is required.",
  });

function validateImageMagicBytes(
  mimeType: "image/jpeg" | "image/png" | "image/webp",
  base64Data: string
): boolean {
  try {
    const cleanB64 = base64Data.replace(/^data:image\/[a-z]+;base64,/i, "").trim();
    const buf = Buffer.from(cleanB64, "base64");
    if (buf.length < 16 || buf.length > 4 * 1024 * 1024) return false;
    if (mimeType === "image/jpeg") {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (mimeType === "image/png") {
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    if (mimeType === "image/webp") {
      return (
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP"
      );
    }
    return false;
  } catch {
    return false;
  }
}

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

  const { locale } = parsed.data;
  const rawImage = parsed.data.image ?? null;
  let validatedImage: { mimeType: "image/jpeg" | "image/png" | "image/webp"; base64Data: string } | null = null;
  if (rawImage) {
    const cleanB64 = rawImage.base64Data.replace(/^data:image\/[a-z]+;base64,/i, "").trim();
    if (!validateImageMagicBytes(rawImage.mimeType, cleanB64)) {
      return NextResponse.json(
        { error: "Invalid or oversized meal image (JPEG/PNG/WebP up to 4MB allowed)." },
        { status: 400, headers: NO_STORE }
      );
    }
    validatedImage = { mimeType: rawImage.mimeType, base64Data: cleanB64 };
  }
  const message =
    parsed.data.message ||
    (locale === "ar"
      ? "حلّل صورة هذه الوجبة وساعدني في تقدير سعراتها."
      : "Analyze this meal photo and help me estimate its nutrition.");
  const todayDate = parsed.data.localDate || new Date().toISOString().slice(0, 10);
  let conversationId = parsed.data.conversationId || null;
  let guestRemaining: number | null = null;
  let guestSessionId: string | null = null;
  let guestCharged = false;

  try {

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

    // Parallelize pre-AI DB reads ONLY (no message/conversation writes before AI succeeds,
    // preventing orphaned unanswered user bubbles or empty ghost conversations on timeout/error!)
    const summarySince = shiftDateString(todayDate, -60);
    const [recentMessages, profileRows, mealAggRows, todayActivityRows, activitySummaryRows] =
      await Promise.all([
        conversationId
          ? db
              .select()
              .from(messages)
              .where(eq(messages.conversationId, conversationId))
              .orderBy(desc(messages.createdAt), desc(messages.id))
              .limit(12)
          : Promise.resolve([]),
        user
          ? db
              .select()
              .from(userProfiles)
              .where(eq(userProfiles.userId, user.id))
              .limit(1)
              .catch(async (profileErr) => {
                await recordAppError({
                  route: "POST /api/chat",
                  errorCode: "CHAT_PROFILE_QUERY_ERROR",
                  message: profileErr instanceof Error ? profileErr.message : String(profileErr),
                  statusCode: 500,
                  userId: user.id,
                  userEmail: user.email,
                  userName: user.name,
                  requestId,
                  ipAddress: ip,
                  userAgent: req.headers.get("user-agent"),
                });
                return [];
              })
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
              .catch(async (mealsErr) => {
                await recordAppError({
                  route: "POST /api/chat",
                  errorCode: "CHAT_MEALS_QUERY_ERROR",
                  message: mealsErr instanceof Error ? mealsErr.message : String(mealsErr),
                  statusCode: 500,
                  userId: user.id,
                  userEmail: user.email,
                  userName: user.name,
                  requestId,
                  ipAddress: ip,
                  userAgent: req.headers.get("user-agent"),
                });
                return [];
              })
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
              .catch(async (actErr) => {
                await recordAppError({
                  route: "POST /api/chat",
                  errorCode: "CHAT_ACTIVITY_QUERY_ERROR",
                  message: actErr instanceof Error ? actErr.message : String(actErr),
                  statusCode: 500,
                  userId: user.id,
                  userEmail: user.email,
                  userName: user.name,
                  requestId,
                  ipAddress: ip,
                  userAgent: req.headers.get("user-agent"),
                });
                return [];
              })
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
              .catch(async (sumErr) => {
                await recordAppError({
                  route: "POST /api/chat",
                  errorCode: "CHAT_SUMMARY_QUERY_ERROR",
                  message: sumErr instanceof Error ? sumErr.message : String(sumErr),
                  statusCode: 500,
                  userId: user.id,
                  userEmail: user.email,
                  userName: user.name,
                  requestId,
                  ipAddress: ip,
                  userAgent: req.headers.get("user-agent"),
                });
                return [];
              })
          : Promise.resolve([]),
      ]);

    const prevMessages = recentMessages.reverse();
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

    // Extract server-persisted pending food confirmation OR multi-turn food investigation ONLY from
    // the immediately preceding assistant message in this ownership-verified conversation.
    let pendingConfirmation: PendingFoodConfirmation | null = null;
    let pendingInvestigation: PendingFoodInvestigation | null = null;
    const lastPrevMsg = prevMessages[prevMessages.length - 1];
    if (lastPrevMsg && lastPrevMsg.role === "assistant" && lastPrevMsg.structuredCard) {
      const sc = lastPrevMsg.structuredCard as { type?: unknown; data?: unknown };
      if (sc.type === "food_confirmation" && sc.data && typeof sc.data === "object") {
        const d = sc.data as Partial<PendingFoodConfirmation>;
        if (
          d.status === "pending" &&
          Array.isArray(d.candidates) &&
          d.candidates.length > 0 &&
          typeof d.expiresAt === "string"
        ) {
          pendingConfirmation = {
            originalQuery: String(d.originalQuery || ""),
            originalMessage: String(d.originalMessage || ""),
            consumedIntent: Boolean(d.consumedIntent),
            quantityGrams: typeof d.quantityGrams === "number" ? d.quantityGrams : null,
            mealType:
              d.mealType === "breakfast" ||
              d.mealType === "lunch" ||
              d.mealType === "dinner" ||
              d.mealType === "snack"
                ? d.mealType
                : "snack",
            candidates: d.candidates
              .slice(0, 3)
              .filter((c) => c && typeof c.id === "string" && typeof c.name === "string")
              .map((c) => ({
                id: String(c.id),
                name: String(c.name),
                nameAr: c.nameAr ? String(c.nameAr) : null,
              })),
            expiresAt: d.expiresAt,
            status: "pending",
          };
        }
      } else if (sc.type === "food_investigation" && sc.data && typeof sc.data === "object") {
        const d = sc.data as Partial<PendingFoodInvestigation>;
        if (
          d.status === "investigating" &&
          typeof d.dishName === "string" &&
          typeof d.expiresAt === "string"
        ) {
          pendingInvestigation = {
            dishName: d.dishName.slice(0, 160),
            recognitionCategory: d.recognitionCategory || "UNKNOWN_OR_AMBIGUOUS_FOOD",
            consumedIntent: Boolean(d.consumedIntent),
            mealType:
              d.mealType === "breakfast" ||
              d.mealType === "lunch" ||
              d.mealType === "dinner" ||
              d.mealType === "snack"
                ? d.mealType
                : "snack",
            knownIngredients: Array.isArray(d.knownIngredients) ? d.knownIngredients.slice(0, 30) : [],
            preparationMethod: typeof d.preparationMethod === "string" ? d.preparationMethod : null,
            portionDescription: typeof d.portionDescription === "string" ? d.portionDescription : null,
            consumedWeightGrams:
              typeof d.consumedWeightGrams === "number" ? d.consumedWeightGrams : null,
            totalRecipeWeightGrams:
              typeof d.totalRecipeWeightGrams === "number" ? d.totalRecipeWeightGrams : null,
            servings: typeof d.servings === "number" ? d.servings : null,
            askedQuestions: Array.isArray(d.askedQuestions)
              ? d.askedQuestions.map((q) => String(q).slice(0, 120)).slice(0, 12)
              : [],
            unknownFactors: Array.isArray(d.unknownFactors)
              ? d.unknownFactors.map((u) => String(u).slice(0, 100)).slice(0, 10)
              : [],
            turnsElapsed: typeof d.turnsElapsed === "number" ? d.turnsElapsed : 1,
            expiresAt: d.expiresAt,
            status: "investigating",
          };
        }
      }
    }

    const usualMeals = user ? await listUserUsualMeals(user.id).catch(() => []) : [];

    // Call AI Orchestrator
    const aiOut = await runNutritionOrchestrator({
      userMessage: message,
      locale,
      userName: user?.name ?? null,
      timezone: profile?.timezone ?? "Asia/Beirut",
      history: prevMessages.map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      })),
      profile,
      todayTotals,
      activityContext,
      pendingConfirmation,
      pendingInvestigation,
      usualMeals,
      imageAttachment: validatedImage,
      requestId,
    });

    // Record upstream AI errors for admin daily error log visibility
    if (aiOut.errorCode) {
      await recordAppError({
        route: "POST /api/chat",
        errorCode: `AI_${aiOut.errorCode}`,
        message: `AI orchestrator returned ${aiOut.errorCode}`,
        statusCode: 502,
        userId: user?.id ?? null,
        userEmail: user?.email ?? null,
        userName: user?.name ?? null,
        guestSessionId,
        requestId,
        ipAddress: ip,
        userAgent: req.headers.get("user-agent"),
      });
    }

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

    // Do NOT persist failed upstream AI error turns into permanent history (prevents empty/broken history entries)
    if (aiOut.errorCode) {
      return NextResponse.json(
        {
          conversationId,
          userMessage: {
            id: `temp_u_${requestId}`,
            role: "user",
            content: message,
            createdAt: new Date().toISOString(),
          },
          assistantMessage: {
            id: `temp_a_${requestId}`,
            role: "assistant",
            content: aiOut.reply,
            structuredCard: null,
            createdAt: new Date().toISOString(),
          },
          guestRemaining,
          errorCode: aiOut.errorCode,
        },
        { headers: NO_STORE }
      );
    }

    // Create conversation cleanly now that we have a real answer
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

    // Persist user + assistant turn atomically together with guaranteed chronological order
    const userTs = new Date();
    const assistantTs = new Date(userTs.getTime() + 5);
    const [[savedUserMsg], [savedAssistantMsg]] = await Promise.all([
      db
        .insert(messages)
        .values({
          conversationId,
          role: "user",
          content: message,
          createdAt: userTs,
        })
        .returning(),
      db
        .insert(messages)
        .values({
          conversationId,
          role: "assistant",
          content: aiOut.reply,
          structuredCard: aiOut.structuredCard,
          createdAt: assistantTs,
        })
        .returning(),
      db
        .update(conversations)
        .set({ updatedAt: assistantTs })
        .where(eq(conversations.id, conversationId)),
    ]);

    return NextResponse.json(
      {
        conversationId,
        userMessage: savedUserMsg,
        assistantMessage: savedAssistantMsg,
        guestRemaining,
        errorCode: null,
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    logEvent("error", "chat_route_exception", { requestId, error: String(err) });
    await recordAppError({
      route: "POST /api/chat",
      errorCode: "CHAT_ROUTE_EXCEPTION",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
      userName: user?.name ?? null,
      guestSessionId,
      requestId,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(
      {
        error:
          locale === "ar"
            ? "تعذّر معالجة رسالة المحادثة حالياً. يرجى المحاولة مرة أخرى."
            : "Failed to process chat request.",
        errorCode: "CHAT_ROUTE_EXCEPTION",
      },
      { status: 500, headers: NO_STORE }
    );
  } finally {
    inflightChatRequests.delete(dedupKey);
  }
}
