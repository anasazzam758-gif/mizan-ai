import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { meals } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";

const createMealSchema = z.object({
  name: z.string().trim().min(1).max(160),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "custom"]).default("lunch"),
  quantityGrams: z.number().min(1).max(5000).default(100),
  calories: z.number().min(0).max(8000),
  protein: z.number().min(0).max(500),
  carbs: z.number().min(0).max(1000),
  fat: z.number().min(0).max(500),
  fiber: z.number().min(0).max(200).nullable().optional(),
  source: z.enum(["verified_db", "estimate"]).default("verified_db"),
  idempotencyKey: z.string().max(120).optional(),
  loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);

  const list = await db
    .select()
    .from(meals)
    .where(and(eq(meals.userId, user.id), eq(meals.loggedDate, date)))
    .orderBy(desc(meals.createdAt));

  return NextResponse.json({ meals: list });
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in to log meals." }, { status: 401 });

  const rl = checkRateLimit(`meals:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many meal requests." }, { status: 429 });

  try {
    const body = await req.json();
    const parsed = createMealSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid meal data." }, { status: 400 });
    }

    const d = parsed.data;
    const loggedDate = d.loggedDate || new Date().toISOString().slice(0, 10);

    // Idempotency check to prevent accidental duplicate logging
    if (d.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(meals)
        .where(and(eq(meals.userId, user.id), eq(meals.idempotencyKey, d.idempotencyKey)))
        .limit(1);
      if (existing) {
        return NextResponse.json({ meal: existing, duplicate: true });
      }
    }

    const [created] = await db
      .insert(meals)
      .values({
        userId: user.id,
        name: d.name,
        mealType: d.mealType,
        quantityGrams: d.quantityGrams,
        calories: Math.round(d.calories),
        protein: Math.round(d.protein * 10) / 10,
        carbs: Math.round(d.carbs * 10) / 10,
        fat: Math.round(d.fat * 10) / 10,
        fiber: d.fiber ?? null,
        source: d.source,
        idempotencyKey: d.idempotencyKey ?? null,
        loggedDate,
      })
      .returning();

    return NextResponse.json({ meal: created }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Failed to log meal." }, { status: 500 });
  }
}
