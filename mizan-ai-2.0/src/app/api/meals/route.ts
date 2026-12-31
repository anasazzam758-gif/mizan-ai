import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { meals, userProfiles } from "@/db/schema";
import { eq, and, desc, lt } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { getFoodById } from "@/lib/nutrition/food-engine";
import { scaleNutrients } from "@/lib/nutrition/calculator";
import { invalidateUserReadCaches } from "@/lib/cache/user-cache";
import { getLocalDateString } from "@/lib/activity/activity-engine";
import { syncDailyFlameSummarySafe } from "@/lib/activity/flame-summary";
import { recordAppError } from "@/lib/monitoring/error-tracker";
import { evaluateAndDispatchForUser } from "@/lib/notifications/notification-store";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const NO_STORE = { "Cache-Control": "no-store, private" };

const createMealSchema = z.object({
  name: z.string().trim().min(1).max(160),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "custom"]).default("lunch"),
  quantityGrams: z.number().finite().min(1).max(5000).default(100),
  calories: z.number().finite().min(0).max(8000),
  protein: z.number().finite().min(0).max(500),
  carbs: z.number().finite().min(0).max(1000),
  fat: z.number().finite().min(0).max(500),
  fiber: z.number().finite().min(0).max(200).nullable().optional(),
  source: z.enum(["verified_db", "estimate"]).default("estimate"),
  matchedFoodId: z.string().trim().max(120).nullable().optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
  loggedDate: z.string().regex(DATE_REGEX).optional(),
});

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });

  const url = new URL(req.url);
  const rawDate = url.searchParams.get("date");
  if (rawDate && !DATE_REGEX.test(rawDate)) {
    return NextResponse.json({ error: "Invalid date format (expected YYYY-MM-DD)." }, { status: 400, headers: NO_STORE });
  }
  try {
    let date = rawDate;
    if (!date) {
      const [profile] = await db
        .select({ timezone: userProfiles.timezone })
        .from(userProfiles)
        .where(eq(userProfiles.userId, user.id))
        .limit(1)
        .catch(() => []);
      date = getLocalDateString(profile?.timezone);
    }

    const rawLimit = Number(url.searchParams.get("limit") ?? 50);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 50;
    const cursorRaw = url.searchParams.get("cursor");
    const cursorDate = cursorRaw ? new Date(cursorRaw) : null;
    const hasValidCursor = cursorDate !== null && Number.isFinite(cursorDate.getTime());

    const whereClause = hasValidCursor
      ? and(eq(meals.userId, user.id), eq(meals.loggedDate, date), lt(meals.createdAt, cursorDate!))
      : and(eq(meals.userId, user.id), eq(meals.loggedDate, date));

    // Lean projection + cursor-based pagination (no SELECT *)
    const rows = await db
      .select({
        id: meals.id,
        name: meals.name,
        mealType: meals.mealType,
        quantityGrams: meals.quantityGrams,
        calories: meals.calories,
        protein: meals.protein,
        carbs: meals.carbs,
        fat: meals.fat,
        fiber: meals.fiber,
        source: meals.source,
        loggedDate: meals.loggedDate,
        createdAt: meals.createdAt,
      })
      .from(meals)
      .where(whereClause)
      .orderBy(desc(meals.createdAt))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const list = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor =
      hasMore && list[list.length - 1]?.createdAt
        ? list[list.length - 1].createdAt.toISOString()
        : null;

    return NextResponse.json({ meals: list, nextCursor }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to load meals." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to log meals." }, { status: 401, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`meals:u:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many meal requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid meal payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = createMealSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid meal data." }, { status: 400, headers: NO_STORE });
  }

  try {
    const d = parsed.data;
    let loggedDate = d.loggedDate;
    if (!loggedDate) {
      const [profile] = await db
        .select({ timezone: userProfiles.timezone })
        .from(userProfiles)
        .where(eq(userProfiles.userId, user.id))
        .limit(1)
        .catch(() => []);
      loggedDate = getLocalDateString(profile?.timezone);
    }

    // Idempotency check scoped strictly to this user
    if (d.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(meals)
        .where(and(eq(meals.userId, user.id), eq(meals.idempotencyKey, d.idempotencyKey)))
        .limit(1);
      if (existing) {
        return NextResponse.json({ meal: existing, duplicate: true }, { headers: NO_STORE });
      }
    }

    // Server-side deterministic nutrition verification (prevents fabricating "verified_db" values)
    let calories = Math.round(d.calories);
    let protein = Math.round(d.protein * 10) / 10;
    let carbs = Math.round(d.carbs * 10) / 10;
    let fat = Math.round(d.fat * 10) / 10;
    let fiber: number | null = d.fiber ?? null;
    let verifiedSource: "verified_db" | "estimate" = "estimate";

    if (d.matchedFoodId) {
      const dbFood = await getFoodById(d.matchedFoodId);
      if (dbFood && dbFood.hasNutritionData && dbFood.calories !== null) {
        const scaled = scaleNutrients(
          {
            calories: dbFood.calories,
            protein: dbFood.protein ?? 0,
            carbs: dbFood.carbs ?? 0,
            fat: dbFood.fat ?? 0,
            fiber: dbFood.fiber,
          },
          d.quantityGrams
        );
        calories = scaled.calories;
        protein = scaled.protein;
        carbs = scaled.carbs;
        fat = scaled.fat;
        fiber = scaled.fiber;
        verifiedSource = dbFood.isEstimated ? "estimate" : "verified_db";
      }
    }

    let created;
    try {
      const [inserted] = await db
        .insert(meals)
        .values({
          userId: user.id,
          name: d.name,
          mealType: d.mealType,
          quantityGrams: d.quantityGrams,
          calories,
          protein,
          carbs,
          fat,
          fiber,
          source: verifiedSource,
          idempotencyKey: d.idempotencyKey ?? null,
          loggedDate,
        })
        .returning();
      created = inserted;
    } catch (insertErr) {
      const code =
        (insertErr as { code?: string; cause?: { code?: string } })?.code ||
        (insertErr as { cause?: { code?: string } })?.cause?.code;
      if (code === "23505" && d.idempotencyKey) {
        const [existing] = await db
          .select()
          .from(meals)
          .where(and(eq(meals.userId, user.id), eq(meals.idempotencyKey, d.idempotencyKey)))
          .limit(1);
        if (existing) {
          return NextResponse.json({ meal: existing, duplicate: true }, { headers: NO_STORE });
        }
      }
      throw insertErr;
    }

    await syncDailyFlameSummarySafe(user.id, loggedDate);
    invalidateUserReadCaches(user.id);
    // Non-blocking event-driven notification check (e.g., daily goal achievement)
    void evaluateAndDispatchForUser(user.id, { allowAiCopy: false }).catch(() => {});
    return NextResponse.json({ meal: created }, { status: 201, headers: NO_STORE });
  } catch (err) {
    await recordAppError({
      route: "POST /api/meals",
      errorCode: "MEAL_LOG_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json({ error: "Failed to log meal." }, { status: 500, headers: NO_STORE });
  }
}
