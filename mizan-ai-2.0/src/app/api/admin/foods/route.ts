import { NextResponse } from "next/server";
import { z } from "zod";
import { sql as neonSql } from "@/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import { listFoodsFromDb, invalidateFoodCatalogCache } from "@/lib/nutrition/food-engine";

const NO_STORE = { "Cache-Control": "no-store, private" };
const SAFE_FOOD_ID = /^[a-z0-9][a-z0-9-]{1,98}[a-z0-9]$/;

const createFoodSchema = z.object({
  id: z.string().trim().regex(SAFE_FOOD_ID, "Use lowercase kebab-case ID (3-100 chars)."),
  nameEn: z.string().trim().min(2).max(160),
  nameAr: z.string().trim().min(2).max(160),
  mainCategory: z.string().trim().min(2).max(80).default("General"),
  subcategory: z.string().trim().min(2).max(80).default("General"),
  caloriesKcal: z.number().finite().min(0).max(2000),
  proteinG: z.number().finite().min(0).max(100),
  carbsG: z.number().finite().min(0).max(100),
  fatG: z.number().finite().min(0).max(100),
  fiberG: z.number().finite().min(0).max(100).optional().default(0),
  servingGrams: z.number().int().min(1).max(2000).default(100),
  servingUnitEn: z.string().trim().min(1).max(80).default("100g"),
  servingUnitAr: z.string().trim().min(1).max(80).default("100 غرام"),
  isEstimated: z.boolean().default(false),
});

const updateFoodSchema = z.object({
  id: z.string().trim().regex(SAFE_FOOD_ID),
  nameEn: z.string().trim().min(2).max(160).optional(),
  nameAr: z.string().trim().min(2).max(160).optional(),
  caloriesKcal: z.number().finite().min(0).max(2000).optional(),
  proteinG: z.number().finite().min(0).max(100).optional(),
  carbsG: z.number().finite().min(0).max(100).optional(),
  fatG: z.number().finite().min(0).max(100).optional(),
  fiberG: z.number().finite().min(0).max(100).optional(),
  servingGrams: z.number().int().min(1).max(2000).optional(),
  isEstimated: z.boolean().optional(),
});

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE }) };
  }
  if (!isAdminRole(user.role)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE }) };
  }
  return { user };
}

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").slice(0, 80);
  const foods = await listFoodsFromDb(q, 50, 0);
  return NextResponse.json({ foods }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rl = await checkRateLimitDistributed(`admin:foods:u:${auth.user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = createFoodSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid food entry data." }, { status: 400, headers: NO_STORE });
  }

  const d = parsed.data;
  try {
    const searchKeywords = `${d.nameEn} ${d.nameAr}`.toLowerCase();
    const status = d.isEstimated ? "Admin Estimated Entry" : "Admin Verified Entry";
    const rows = (await neonSql`
      INSERT INTO foods (
        id, name_en, name_ar, main_category, subcategory, food_state,
        calories_kcal, protein_g, carbs_g, fat_g, fiber_g,
        serving_unit_en, serving_unit_ar, serving_grams,
        data_source, is_estimated, search_keywords, food_type,
        origin_cuisine, local_or_imported, form_state,
        availability_lebanon, availability_nahr_al_bared, nutrition_data_status
      ) VALUES (
        ${d.id}, ${d.nameEn}, ${d.nameAr}, ${d.mainCategory}, ${d.subcategory}, 'COOKED',
        ${d.caloriesKcal}, ${d.proteinG}, ${d.carbsG}, ${d.fatG}, ${d.fiberG},
        ${d.servingUnitEn}, ${d.servingUnitAr}, ${d.servingGrams},
        'Admin Console', ${d.isEstimated}, ${searchKeywords}, 'dish',
        'Levantine', 'Local', 'Ready', 'Common', 'Available', ${status}
      )
      RETURNING id, name_en, name_ar, calories_kcal, protein_g, carbs_g, fat_g, serving_grams, is_estimated
    `) as Record<string, unknown>[];

    invalidateFoodCatalogCache();
    return NextResponse.json({ food: rows[0] }, { status: 201, headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to create food entry." }, { status: 500, headers: NO_STORE });
  }
}

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rl = await checkRateLimitDistributed(`admin:foods:u:${auth.user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = updateFoodSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid food update payload." }, { status: 400, headers: NO_STORE });
  }

  const d = parsed.data;
  try {
    const rows = (await neonSql`
      UPDATE foods
      SET
        name_en = COALESCE(${d.nameEn ?? null}, name_en),
        name_ar = COALESCE(${d.nameAr ?? null}, name_ar),
        calories_kcal = COALESCE(${d.caloriesKcal ?? null}, calories_kcal),
        protein_g = COALESCE(${d.proteinG ?? null}, protein_g),
        carbs_g = COALESCE(${d.carbsG ?? null}, carbs_g),
        fat_g = COALESCE(${d.fatG ?? null}, fat_g),
        fiber_g = COALESCE(${d.fiberG ?? null}, fiber_g),
        serving_grams = COALESCE(${d.servingGrams ?? null}, serving_grams),
        is_estimated = COALESCE(${d.isEstimated ?? null}, is_estimated)
      WHERE id = ${d.id}
      RETURNING id, name_en, name_ar, calories_kcal, protein_g, carbs_g, fat_g, serving_grams, is_estimated
    `) as Record<string, unknown>[];

    if (rows.length === 0) {
      return NextResponse.json({ error: "Food entry not found." }, { status: 404, headers: NO_STORE });
    }
    invalidateFoodCatalogCache();
    return NextResponse.json({ food: rows[0] }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to update food entry." }, { status: 500, headers: NO_STORE });
  }
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const rl = await checkRateLimitDistributed(`admin:foods:u:${auth.user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const url = new URL(req.url);
  const id = (url.searchParams.get("id") || "").trim();
  if (!SAFE_FOOD_ID.test(id)) {
    return NextResponse.json({ error: "Invalid food ID." }, { status: 400, headers: NO_STORE });
  }

  try {
    const rows = (await neonSql`DELETE FROM foods WHERE id = ${id} RETURNING id`) as { id: string }[];
    if (rows.length === 0) {
      return NextResponse.json({ error: "Food entry not found." }, { status: 404, headers: NO_STORE });
    }
    invalidateFoodCatalogCache();
    return NextResponse.json({ ok: true, id: rows[0].id }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Failed to delete food entry." }, { status: 500, headers: NO_STORE });
  }
}
