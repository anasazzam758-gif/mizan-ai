import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { meals } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { invalidateUserReadCaches } from "@/lib/cache/user-cache";
import { syncDailyFlameSummarySafe } from "@/lib/activity/flame-summary";
import { recordAppError } from "@/lib/monitoring/error-tracker";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store, private" };

const updateMealSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "custom"]).optional(),
    quantityGrams: z.number().finite().min(1).max(5000).optional(),
    calories: z.number().finite().min(0).max(8000).optional(),
    protein: z.number().finite().min(0).max(500).optional(),
    carbs: z.number().finite().min(0).max(1000).optional(),
    fat: z.number().finite().min(0).max(500).optional(),
    fiber: z.number().finite().min(0).max(200).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required." });

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });

  const rl = await checkRateLimitDistributed(`meals:edit:u:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid meal ID." }, { status: 400, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = updateMealSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid meal update fields." }, { status: 400, headers: NO_STORE });
  }

  try {
    const d = parsed.data;
    const updates: Record<string, unknown> = {};
    if (d.name !== undefined) updates.name = d.name;
    if (d.mealType !== undefined) updates.mealType = d.mealType;
    if (d.quantityGrams !== undefined) updates.quantityGrams = d.quantityGrams;
    if (d.calories !== undefined) {
      updates.calories = Math.round(d.calories);
      updates.source = "estimate"; // Manually edited nutrition values cannot remain verified_db
    }
    if (d.protein !== undefined) {
      updates.protein = Math.round(d.protein * 10) / 10;
      updates.source = "estimate";
    }
    if (d.carbs !== undefined) {
      updates.carbs = Math.round(d.carbs * 10) / 10;
      updates.source = "estimate";
    }
    if (d.fat !== undefined) {
      updates.fat = Math.round(d.fat * 10) / 10;
      updates.source = "estimate";
    }
    if (d.fiber !== undefined) updates.fiber = d.fiber;

    const [updated] = await db
      .update(meals)
      .set(updates)
      .where(and(eq(meals.id, id), eq(meals.userId, user.id)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Meal not found" }, { status: 404, headers: NO_STORE });
    }
    if (updated.loggedDate) {
      await syncDailyFlameSummarySafe(user.id, updated.loggedDate);
    }
    invalidateUserReadCaches(user.id);
    return NextResponse.json({ meal: updated }, { headers: NO_STORE });
  } catch (err) {
    await recordAppError({
      route: "PATCH /api/meals/[id]",
      errorCode: "MEAL_UPDATE_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json({ error: "Failed to update meal." }, { status: 500, headers: NO_STORE });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });

  const rl = await checkRateLimitDistributed(`meals:del:u:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid meal ID." }, { status: 400, headers: NO_STORE });
  }

  try {
    const deleted = await db
      .delete(meals)
      .where(and(eq(meals.id, id), eq(meals.userId, user.id)))
      .returning({ id: meals.id, loggedDate: meals.loggedDate });

    if (deleted.length === 0) {
      return NextResponse.json({ error: "Meal not found" }, { status: 404, headers: NO_STORE });
    }
    if (deleted[0].loggedDate) {
      await syncDailyFlameSummarySafe(user.id, deleted[0].loggedDate);
    }
    invalidateUserReadCaches(user.id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    await recordAppError({
      route: "DELETE /api/meals/[id]",
      errorCode: "MEAL_DELETE_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json({ error: "Failed to delete meal." }, { status: 500, headers: NO_STORE });
  }
}
