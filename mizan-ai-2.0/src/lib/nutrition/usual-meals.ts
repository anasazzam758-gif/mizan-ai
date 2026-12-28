import { z } from "zod";
import { sql as neonSql } from "@/db";
import { getOrLoadUserCache, invalidateUserReadCaches } from "@/lib/cache/user-cache";
import { normalizeArabicText } from "@/lib/nutrition/food-engine";

export interface UsualMealRecord {
  id: string;
  userId: string;
  name: string;
  normalizedName: string;
  mealType: "breakfast" | "lunch" | "dinner" | "snack" | "custom";
  quantityGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  source: "verified_db" | "estimate";
  matchedFoodId: string | null;
  ingredientsSummary: string | null;
  useCount: number;
  lastUsedAt: string;
  createdAt: string;
}

export const saveUsualMealSchema = z.object({
  name: z.string().trim().min(2).max(160),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "custom"]).default("lunch"),
  quantityGrams: z.number().finite().min(1).max(5000).default(100),
  calories: z.number().finite().min(0).max(8000),
  protein: z.number().finite().min(0).max(500),
  carbs: z.number().finite().min(0).max(1000),
  fat: z.number().finite().min(0).max(500),
  fiber: z.number().finite().min(0).max(200).nullable().optional(),
  source: z.enum(["verified_db", "estimate"]).default("estimate"),
  matchedFoodId: z.string().trim().max(120).nullable().optional(),
  ingredientsSummary: z.string().trim().max(300).nullable().optional(),
});

export type SaveUsualMealInput = z.infer<typeof saveUsualMealSchema>;

export const USUAL_MEALS_DDL = `
CREATE TABLE IF NOT EXISTS mizan_user_usual_meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
  name text NOT NULL,
  normalized_name text NOT NULL,
  meal_type text NOT NULL DEFAULT 'lunch',
  quantity_grams real NOT NULL DEFAULT 100,
  calories real NOT NULL DEFAULT 0,
  protein real NOT NULL DEFAULT 0,
  carbs real NOT NULL DEFAULT 0,
  fat real NOT NULL DEFAULT 0,
  fiber real,
  source text NOT NULL DEFAULT 'estimate',
  matched_food_id text,
  ingredients_summary text,
  use_count integer NOT NULL DEFAULT 1,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mizan_usual_meals_user_norm_uq UNIQUE (user_id, normalized_name)
);

CREATE INDEX IF NOT EXISTS mizan_usual_meals_user_used_idx
  ON mizan_user_usual_meals (user_id, last_used_at DESC);
`;

let tableEnsured = false;

export async function ensureUsualMealsTable(): Promise<void> {
  if (tableEnsured) return;
  await neonSql`
    CREATE TABLE IF NOT EXISTS mizan_user_usual_meals (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
      name text NOT NULL,
      normalized_name text NOT NULL,
      meal_type text NOT NULL DEFAULT 'lunch',
      quantity_grams real NOT NULL DEFAULT 100,
      calories real NOT NULL DEFAULT 0,
      protein real NOT NULL DEFAULT 0,
      carbs real NOT NULL DEFAULT 0,
      fat real NOT NULL DEFAULT 0,
      fiber real,
      source text NOT NULL DEFAULT 'estimate',
      matched_food_id text,
      ingredients_summary text,
      use_count integer NOT NULL DEFAULT 1,
      last_used_at timestamptz NOT NULL DEFAULT now(),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT mizan_usual_meals_user_norm_uq UNIQUE (user_id, normalized_name)
    )
  `;
  await neonSql`
    CREATE INDEX IF NOT EXISTS mizan_usual_meals_user_used_idx
      ON mizan_user_usual_meals (user_id, last_used_at DESC)
  `;
  tableEnsured = true;
}

export function normalizeMealNameForMatch(raw: string): string {
  return normalizeArabicText(raw)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mapRow(r: Record<string, unknown>): UsualMealRecord {
  const mealType = String(r.meal_type || "lunch");
  return {
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    normalizedName: String(r.normalized_name),
    mealType: (["breakfast", "lunch", "dinner", "snack", "custom"].includes(mealType)
      ? mealType
      : "lunch") as UsualMealRecord["mealType"],
    quantityGrams: Number(r.quantity_grams ?? 100),
    calories: Math.round(Number(r.calories ?? 0)),
    protein: Math.round(Number(r.protein ?? 0) * 10) / 10,
    carbs: Math.round(Number(r.carbs ?? 0) * 10) / 10,
    fat: Math.round(Number(r.fat ?? 0) * 10) / 10,
    fiber: r.fiber !== null && r.fiber !== undefined ? Number(r.fiber) : null,
    source: r.source === "verified_db" ? "verified_db" : "estimate",
    matchedFoodId: r.matched_food_id ? String(r.matched_food_id) : null,
    ingredientsSummary: r.ingredients_summary ? String(r.ingredients_summary) : null,
    useCount: Number(r.use_count ?? 1),
    lastUsedAt: new Date(String(r.last_used_at || Date.now())).toISOString(),
    createdAt: new Date(String(r.created_at || Date.now())).toISOString(),
  };
}

/**
 * Lists a user's own saved usual meals (cached per-user for 30s to avoid DB load on every chat turn).
 */
export async function listUserUsualMeals(userId: string): Promise<UsualMealRecord[]> {
  return getOrLoadUserCache(userId, "usual_meals", 30_000, async () => {
    await ensureUsualMealsTable();
    const rows = (await neonSql`
      SELECT * FROM mizan_user_usual_meals
      WHERE user_id = ${userId}::uuid
      ORDER BY use_count DESC, last_used_at DESC
      LIMIT 50
    `) as Record<string, unknown>[];
    return rows.map(mapRow);
  });
}

/**
 * Saves or updates a user's own usual meal (strictly scoped to userId, capped at 50 per user).
 */
export async function saveUserUsualMeal(
  userId: string,
  input: SaveUsualMealInput
): Promise<UsualMealRecord> {
  await ensureUsualMealsTable();
  const normalizedName = normalizeMealNameForMatch(input.name);
  if (!normalizedName) {
    throw new Error("Meal name cannot be empty.");
  }

  // Keep per-user table lightweight (max 50 saved usual meals per user; evict least-recently used)
  const existingCountRows = (await neonSql`
    SELECT id FROM mizan_user_usual_meals
    WHERE user_id = ${userId}::uuid AND normalized_name <> ${normalizedName}
    ORDER BY last_used_at ASC
  `) as Record<string, unknown>[];

  if (existingCountRows.length >= 50) {
    const oldestId = String(existingCountRows[0].id);
    await neonSql`
      DELETE FROM mizan_user_usual_meals
      WHERE id = ${oldestId}::uuid AND user_id = ${userId}::uuid
    `;
  }

  const rows = (await neonSql`
    INSERT INTO mizan_user_usual_meals (
      user_id, name, normalized_name, meal_type, quantity_grams,
      calories, protein, carbs, fat, fiber, source, matched_food_id,
      ingredients_summary, use_count, last_used_at
    ) VALUES (
      ${userId}::uuid, ${input.name}, ${normalizedName}, ${input.mealType},
      ${input.quantityGrams}, ${Math.round(input.calories)},
      ${Math.round(input.protein * 10) / 10}, ${Math.round(input.carbs * 10) / 10},
      ${Math.round(input.fat * 10) / 10}, ${input.fiber ?? null},
      ${input.source}, ${input.matchedFoodId ?? null},
      ${input.ingredientsSummary ?? null}, 1, now()
    )
    ON CONFLICT (user_id, normalized_name) DO UPDATE SET
      name = EXCLUDED.name,
      meal_type = EXCLUDED.meal_type,
      quantity_grams = EXCLUDED.quantity_grams,
      calories = EXCLUDED.calories,
      protein = EXCLUDED.protein,
      carbs = EXCLUDED.carbs,
      fat = EXCLUDED.fat,
      fiber = EXCLUDED.fiber,
      source = EXCLUDED.source,
      matched_food_id = EXCLUDED.matched_food_id,
      ingredients_summary = COALESCE(EXCLUDED.ingredients_summary, mizan_user_usual_meals.ingredients_summary),
      last_used_at = now()
    RETURNING *
  `) as Record<string, unknown>[];

  invalidateUserReadCaches(userId);
  return mapRow(rows[0]);
}

export async function touchUserUsualMeal(userId: string, id: string): Promise<boolean> {
  await ensureUsualMealsTable();
  const rows = (await neonSql`
    UPDATE mizan_user_usual_meals
    SET use_count = use_count + 1, last_used_at = now()
    WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
    RETURNING id
  `) as Record<string, unknown>[];
  invalidateUserReadCaches(userId);
  return rows.length > 0;
}

export async function deleteUserUsualMeal(userId: string, id: string): Promise<boolean> {
  await ensureUsualMealsTable();
  const rows = (await neonSql`
    DELETE FROM mizan_user_usual_meals
    WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
    RETURNING id
  `) as Record<string, unknown>[];
  invalidateUserReadCaches(userId);
  return rows.length > 0;
}

/**
 * Phrases showing the user explicitly modified or wants to edit a meal this time
 * (so we should NOT blindly assume it's identical to their usual meal — let AI adjust!).
 */
const MODIFICATION_OR_CHANGE_REGEX =
  /(بدون|بلا\s+|نقصت|شلت|زدت|أضفت|ضفت|عدّلت|عدلت|غيّرت|غيرت|بدل\s+|بدال|هالمرة\s+غير|مختلف|without|no\s+(?:oil|rice|bread|cheese|sauce)|changed|modified|different\s+this\s+time|added\s+extra|skipped\s+the|instead\s+of)/i;

const EATING_OR_LOGGING_INTENT_REGEX =
  /(أكلت|اكلت|تغديت|تغدّيت|تعشيت|تعشّيت|أفطرت|افطرت|فطرت|شربت|تناولت|سجّل|سجل|احسب|أحسب|عم\s+آكل|عم\s+اكل|باكل|بآكل|وجبتي|غداي|فطوري|عشاي|ate|had|eaten|eating|drank|log|track|my\s+usual|same\s+as\s+usual|زي\s+العادة|مثل\s+العادة|نفس\s+العادة)/i;

const STOP_WORDS = new Set([
  "اكلت", "تغديت", "تعشيت", "افطرت", "فطرت", "شربت", "تناولت", "اليوم", "الصبح", "الظهر", "المسا",
  "سجل", "سجلي", "احسب", "احسبلي", "لي", "في", "من", "مع", "على", "عن", "وجبه", "وجبة", "صحن", "طبق",
  "ate", "had", "for", "lunch", "dinner", "breakfast", "snack", "today", "my", "a", "an", "the", "log", "me", "some", "with", "and",
]);

function extractContentTokens(normalized: string): string[] {
  return normalized
    .split(/\s+/)
    .map((t) => t.replace(/^ال(?=\S{3,})/, "")) // strip Arabic leading "ال" for cleaner matching (الرز == رز)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/**
 * Checks whether the user's message matches one of THIS user's own saved usual meals.
 * Returns null if the user explicitly indicated a change/modification (so Gemini can adjust it).
 */
export function findMatchingUsualMeal(
  userMessage: string,
  usualMeals: UsualMealRecord[]
): UsualMealRecord | null {
  if (!usualMeals || usualMeals.length === 0) return null;
  if (MODIFICATION_OR_CHANGE_REGEX.test(userMessage)) return null;

  // Require either eating/logging intent OR a concise direct meal phrase (<= 6 words)
  const wordCount = userMessage.trim().split(/\s+/).length;
  if (wordCount > 6 && !EATING_OR_LOGGING_INTENT_REGEX.test(userMessage)) {
    return null;
  }

  // Don't hijack explicit custom gram quantities like "أكلت 350 غرام رز" when user is specifying a brand-new weight
  if (/\b\d{2,4}\s*(g|gm|gram|grams|غ|غرام|جرام|مل|ml)\b/i.test(userMessage)) {
    return null;
  }

  const normMsg = normalizeMealNameForMatch(userMessage);
  if (!normMsg) return null;
  const msgTokens = extractContentTokens(normMsg);
  if (msgTokens.length === 0) return null;
  const msgTokenSet = new Set(msgTokens);

  let best: { meal: UsualMealRecord; score: number } | null = null;

  for (const meal of usualMeals) {
    const mealNorm = meal.normalizedName || normalizeMealNameForMatch(meal.name);
    if (!mealNorm) continue;

    // 1. Direct substring match on normalized meal name
    if (normMsg.includes(mealNorm)) {
      const score = 100 + mealNorm.length;
      if (!best || score > best.score) best = { meal, score };
      continue;
    }

    // 2. Token overlap match (e.g. saved "رز ودجاج مشوي" vs message "أكلت رز ودجاج")
    const mealTokens = extractContentTokens(mealNorm);
    if (mealTokens.length === 0) continue;

    let matchedMealTokens = 0;
    for (const mt of mealTokens) {
      if (msgTokenSet.has(mt)) {
        matchedMealTokens++;
      } else {
        // Handle Arabic prefix "و" (e.g. "ودجاج" matching "دجاج")
        const withoutWaw = mt.startsWith("و") && mt.length >= 4 ? mt.slice(1) : null;
        if (withoutWaw && msgTokenSet.has(withoutWaw)) {
          matchedMealTokens++;
        } else if (
          msgTokens.some(
            (ut) =>
              (ut.startsWith("و") && ut.length >= 4 && ut.slice(1) === mt) ||
              (mt.length >= 4 && ut.length >= 4 && (ut.includes(mt) || mt.includes(ut)))
          )
        ) {
          matchedMealTokens++;
        }
      }
    }

    const coverageOfMeal = matchedMealTokens / mealTokens.length;
    const coverageOfMsg = matchedMealTokens / msgTokens.length;

    // Strong match: all tokens of the user's phrase match the saved meal OR >= 65% of saved meal tokens match
    if (
      matchedMealTokens >= 1 &&
      ((mealTokens.length === 1 && matchedMealTokens === 1) ||
        (matchedMealTokens >= 2 && (coverageOfMeal >= 0.6 || coverageOfMsg >= 0.8)))
    ) {
      const score = Math.round(coverageOfMeal * 50 + coverageOfMsg * 40 + Math.min(meal.useCount, 10));
      if (!best || score > best.score) {
        best = { meal, score };
      }
    }
  }

  return best && best.score >= 60 ? best.meal : null;
}
