import { sql } from "@/db";

export interface FoodRecord {
  id: string;
  name: string;
  nameAr: string | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  servingSizeGrams: number;
  nutritionCompleteness: string | null;
}

/**
 * Searches the existing Neon `foods` table using safe parameterized queries.
 * Adapts gracefully to column variations while never fabricating DB records.
 */
export async function searchFoodsInDb(query: string, limit = 8): Promise<FoodRecord[]> {
  const clean = query.trim().slice(0, 80);
  if (!clean) return [];
  const pattern = `%${clean}%`;

  try {
    const rows = (await sql`
      SELECT
        id::text AS id,
        COALESCE(name_en, name, '') AS name,
        COALESCE(name_ar, name, '') AS name_ar,
        COALESCE(calories, calories_per_100g, 0)::real AS calories,
        COALESCE(protein, protein_per_100g, 0)::real AS protein,
        COALESCE(carbs, carbohydrates, carbs_per_100g, 0)::real AS carbs,
        COALESCE(fat, fats, fat_per_100g, 0)::real AS fat,
        fiber::real AS fiber,
        COALESCE(serving_size_grams, 100)::real AS serving_size_grams
      FROM foods
      WHERE
        (COALESCE(name_en, name, '') ILIKE ${pattern}
        OR COALESCE(name_ar, '') ILIKE ${pattern})
      LIMIT ${limit}
    `) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name || r.name_ar || "Food"),
      nameAr: r.name_ar ? String(r.name_ar) : null,
      calories: Number(r.calories || 0),
      protein: Number(r.protein || 0),
      carbs: Number(r.carbs || 0),
      fat: Number(r.fat || 0),
      fiber: r.fiber !== null && r.fiber !== undefined ? Number(r.fiber) : null,
      servingSizeGrams: Number(r.serving_size_grams || 100),
      nutritionCompleteness: "verified",
    }));
  } catch {
    // Fallback query for simpler `foods` schemas (name, calories, protein, carbs, fat)
    try {
      const rows = (await sql`
        SELECT
          id::text AS id,
          name::text AS name,
          calories::real AS calories,
          protein::real AS protein,
          carbs::real AS carbs,
          fat::real AS fat
        FROM foods
        WHERE name ILIKE ${pattern}
        LIMIT ${limit}
      `) as Record<string, unknown>[];

      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name || "Food"),
        nameAr: null,
        calories: Number(r.calories || 0),
        protein: Number(r.protein || 0),
        carbs: Number(r.carbs || 0),
        fat: Number(r.fat || 0),
        fiber: null,
        servingSizeGrams: 100,
        nutritionCompleteness: "verified",
      }));
    } catch {
      return [];
    }
  }
}

export async function listFoodsFromDb(search: string, limit = 24, offset = 0): Promise<FoodRecord[]> {
  const clean = search.trim().slice(0, 80);
  if (clean) return searchFoodsInDb(clean, limit);

  try {
    const rows = (await sql`
      SELECT
        id::text AS id,
        COALESCE(name_en, name, '') AS name,
        COALESCE(name_ar, name, '') AS name_ar,
        COALESCE(calories, calories_per_100g, 0)::real AS calories,
        COALESCE(protein, protein_per_100g, 0)::real AS protein,
        COALESCE(carbs, carbohydrates, carbs_per_100g, 0)::real AS carbs,
        COALESCE(fat, fats, fat_per_100g, 0)::real AS fat
      FROM foods
      LIMIT ${limit} OFFSET ${offset}
    `) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name || r.name_ar || "Food"),
      nameAr: r.name_ar ? String(r.name_ar) : null,
      calories: Number(r.calories || 0),
      protein: Number(r.protein || 0),
      carbs: Number(r.carbs || 0),
      fat: Number(r.fat || 0),
      fiber: null,
      servingSizeGrams: 100,
      nutritionCompleteness: "verified",
    }));
  } catch {
    return [];
  }
}

export function extractFoodKeywords(message: string): string[] {
  const stopWords = new Set([
    "i", "ate", "eat", "had", "for", "breakfast", "lunch", "dinner", "snack", "grams", "gram", "g", "of", "the", "a", "an", "with", "and", "how", "many", "calories", "in",
    "أكلت", "اكلت", "تناولت", "فطور", "غداء", "عشاء", "سناك", "غرام", "جرام", "من", "في", "كم", "سعرة", "سعرات", "حرارية", "بدي", "اريد", "حساب", "وجبة", "اليوم",
  ]);
  return message
    .replace(/[0-9.,?!؟،]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 3 && !stopWords.has(w))
    .slice(0, 4);
}
