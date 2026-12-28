import { sql } from "@/db";

export interface FoodRecord {
  id: string;
  name: string;
  nameAr: string | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  servingSizeGrams: number;
  servingUnitEn: string | null;
  servingUnitAr: string | null;
  isEstimated: boolean;
  hasNutritionData: boolean;
  nutritionDataStatus: string;
  confidenceLevel: string;
  nutritionCompleteness: "verified" | "estimated_db" | "unknown";
}

function normalizeArabicText(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670]/g, "") // strip tashkeel/diacritics
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

function mapFoodRow(r: Record<string, unknown>): FoodRecord {
  const hasCalories = r.calories_kcal !== null && r.calories_kcal !== undefined;
  const isEstimated = Boolean(r.is_estimated);
  const status = String(r.nutrition_data_status || (hasCalories ? "Verified" : "UNKNOWN"));
  const hasNutritionData = hasCalories && !/unknown/i.test(status);

  return {
    id: String(r.id),
    name: String(r.name_en || r.name_ar || "Food"),
    nameAr: r.name_ar ? String(r.name_ar) : null,
    calories: hasCalories ? Number(r.calories_kcal) : null,
    protein: r.protein_g !== null && r.protein_g !== undefined ? Number(r.protein_g) : null,
    carbs: r.carbs_g !== null && r.carbs_g !== undefined ? Number(r.carbs_g) : null,
    fat: r.fat_g !== null && r.fat_g !== undefined ? Number(r.fat_g) : null,
    fiber: r.fiber_g !== null && r.fiber_g !== undefined ? Number(r.fiber_g) : null,
    servingSizeGrams: Number(r.serving_grams || 100),
    servingUnitEn: r.serving_unit_en ? String(r.serving_unit_en) : null,
    servingUnitAr: r.serving_unit_ar ? String(r.serving_unit_ar) : null,
    isEstimated,
    hasNutritionData,
    nutritionDataStatus: status,
    confidenceLevel: String(r.confidence_level || "MEDIUM"),
    nutritionCompleteness: !hasNutritionData
      ? "unknown"
      : isEstimated
      ? "estimated_db"
      : "verified",
  };
}

interface IndexedFoodEntry {
  record: FoodRecord;
  nameEnLower: string;
  nameArLower: string;
  nameArNorm: string;
  altEnLower: string;
  altArLower: string;
  altArNorm: string;
  keywordsLower: string;
  hasCalories: boolean;
}

const FOOD_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
let catalogCache: { entries: IndexedFoodEntry[]; byId: Map<string, FoodRecord>; expiresAt: number } | null = null;
let inflightCatalogLoad: Promise<{ entries: IndexedFoodEntry[]; byId: Map<string, FoodRecord>; expiresAt: number } | null> | null = null;

function isTestEnv(): boolean {
  return Boolean(process.env.VITEST || process.env.NODE_ENV === "test");
}

export function invalidateFoodCatalogCache(): void {
  catalogCache = null;
}

function buildIndexedEntry(r: Record<string, unknown>): IndexedFoodEntry {
  const record = mapFoodRow(r);
  const nameEn = String(r.name_en || "");
  const nameAr = String(r.name_ar || "");
  const altEn = String(r.alt_names_en || "");
  const altAr = String(r.alt_names_ar || "");
  const kw = String(r.search_keywords || "");
  return {
    record,
    nameEnLower: nameEn.toLowerCase(),
    nameArLower: nameAr.toLowerCase(),
    nameArNorm: normalizeArabicText(nameAr.toLowerCase()),
    altEnLower: altEn.toLowerCase(),
    altArLower: altAr.toLowerCase(),
    altArNorm: normalizeArabicText(altAr.toLowerCase()),
    keywordsLower: kw.toLowerCase(),
    hasCalories: record.calories !== null,
  };
}

async function loadFoodCatalogCached() {
  if (isTestEnv()) return null;
  const now = Date.now();
  if (catalogCache && catalogCache.expiresAt > now) {
    return catalogCache;
  }
  if (inflightCatalogLoad) {
    return inflightCatalogLoad;
  }

  inflightCatalogLoad = (async () => {
    try {
      const rows = (await sql`
        SELECT
          id::text AS id,
          name_en,
          name_ar,
          alt_names_en,
          alt_names_ar,
          search_keywords,
          calories_kcal,
          protein_g,
          carbs_g,
          fat_g,
          fiber_g,
          serving_grams,
          serving_unit_en,
          serving_unit_ar,
          is_estimated,
          nutrition_data_status,
          confidence_level::text AS confidence_level
        FROM foods
        ORDER BY
          (CASE WHEN calories_kcal IS NOT NULL THEN 0 ELSE 1 END) ASC,
          is_estimated ASC,
          name_en ASC
      `) as Record<string, unknown>[];

      const entries = rows.map(buildIndexedEntry);
      const byId = new Map<string, FoodRecord>();
      for (const e of entries) {
        byId.set(e.record.id, e.record);
      }
      catalogCache = { entries, byId, expiresAt: Date.now() + FOOD_CACHE_TTL_MS };
      return catalogCache;
    } catch {
      return catalogCache; // Serve stale cache if Neon briefly blips
    } finally {
      inflightCatalogLoad = null;
    }
  })();

  return inflightCatalogLoad;
}

/**
 * Fetches a single food record by exact ID from Neon `foods` table (with 5-min in-memory cache).
 * Used for deterministic server-side macro verification on meal logging.
 */
export async function getFoodById(id: string): Promise<FoodRecord | null> {
  const cleanId = id.trim().slice(0, 120);
  if (!cleanId) return null;

  const cached = await loadFoodCatalogCached();
  if (cached) {
    return cached.byId.get(cleanId) ?? null;
  }

  try {
    const rows = (await sql`
      SELECT
        id::text AS id,
        name_en,
        name_ar,
        calories_kcal,
        protein_g,
        carbs_g,
        fat_g,
        fiber_g,
        serving_grams,
        serving_unit_en,
        serving_unit_ar,
        is_estimated,
        nutrition_data_status,
        confidence_level::text AS confidence_level
      FROM foods
      WHERE id = ${cleanId}
      LIMIT 1
    `) as Record<string, unknown>[];

    return rows[0] ? mapFoodRow(rows[0]) : null;
  } catch {
    return null;
  }
}

/**
 * Searches the real Neon `foods` table using cached pre-normalized catalog (sub-millisecond)
 * with direct parameterized SQL fallback in test environments.
 */
export async function searchFoodsInDb(query: string, limit = 8, offset = 0): Promise<FoodRecord[]> {
  const clean = query.trim().slice(0, 80);
  if (!clean) return [];

  const safeLimit = Math.min(50, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 8));
  const safeOffset = Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0);

  const cached = await loadFoodCatalogCached();
  if (cached) {
    const cleanLower = clean.toLowerCase();
    const normArabic = normalizeArabicText(cleanLower);
    const scored: { entry: IndexedFoodEntry; rank: number }[] = [];

    for (const entry of cached.entries) {
      let rank = -1;
      if (entry.nameEnLower === cleanLower || entry.nameArLower === cleanLower) {
        rank = 0;
      } else if (entry.nameEnLower.includes(cleanLower) || entry.nameArLower.includes(cleanLower)) {
        rank = 1;
      } else if (normArabic && entry.nameArNorm.includes(normArabic)) {
        rank = 2;
      } else if (
        entry.altArLower.includes(cleanLower) ||
        entry.altEnLower.includes(cleanLower) ||
        (normArabic && entry.altArNorm.includes(normArabic))
      ) {
        rank = 3;
      } else if (entry.keywordsLower.includes(cleanLower)) {
        rank = 4;
      }
      if (rank >= 0) {
        scored.push({ entry, rank });
      }
    }

    scored.sort((a, b) => {
      const calDiff = (a.entry.hasCalories ? 0 : 1) - (b.entry.hasCalories ? 0 : 1);
      if (calDiff !== 0) return calDiff;
      if (a.rank !== b.rank) return a.rank - b.rank;
      const estDiff = (a.entry.record.isEstimated ? 1 : 0) - (b.entry.record.isEstimated ? 1 : 0);
      if (estDiff !== 0) return estDiff;
      return a.entry.nameEnLower.localeCompare(b.entry.nameEnLower);
    });

    return scored.slice(safeOffset, safeOffset + safeLimit).map((s) => s.entry.record);
  }

  const rawPattern = `%${clean}%`;
  const normArabic = normalizeArabicText(clean);
  const normPattern = `%${normArabic}%`;

  try {
    const rows = (await sql`
      SELECT
        id::text AS id,
        name_en,
        name_ar,
        calories_kcal,
        protein_g,
        carbs_g,
        fat_g,
        fiber_g,
        serving_grams,
        serving_unit_en,
        serving_unit_ar,
        is_estimated,
        nutrition_data_status,
        confidence_level::text AS confidence_level
      FROM foods
      WHERE
        name_en ILIKE ${rawPattern}
        OR name_ar ILIKE ${rawPattern}
        OR COALESCE(alt_names_en, '') ILIKE ${rawPattern}
        OR COALESCE(alt_names_ar, '') ILIKE ${rawPattern}
        OR COALESCE(search_keywords, '') ILIKE ${rawPattern}
        OR translate(COALESCE(name_ar, '') || ' ' || COALESCE(alt_names_ar, ''), 'أإآةى', 'ااهي') ILIKE ${normPattern}
      ORDER BY
        (CASE WHEN calories_kcal IS NOT NULL THEN 0 ELSE 1 END) ASC,
        (CASE
          WHEN name_en ILIKE ${clean} OR name_ar ILIKE ${clean} THEN 0
          WHEN name_en ILIKE ${rawPattern} OR name_ar ILIKE ${rawPattern} THEN 1
          WHEN translate(COALESCE(name_ar, ''), 'أإآةى', 'ااهي') ILIKE ${normPattern} THEN 2
          WHEN COALESCE(alt_names_ar, '') ILIKE ${rawPattern} OR COALESCE(alt_names_en, '') ILIKE ${rawPattern} THEN 3
          ELSE 4
        END) ASC,
        is_estimated ASC,
        name_en ASC
      LIMIT ${safeLimit} OFFSET ${safeOffset}
    `) as Record<string, unknown>[];

    return rows.map(mapFoodRow);
  } catch {
    return [];
  }
}

export async function listFoodsFromDb(search: string, limit = 24, offset = 0): Promise<FoodRecord[]> {
  const safeLimit = Math.min(50, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 24));
  const safeOffset = Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0);
  const clean = search.trim().slice(0, 80);
  if (clean) return searchFoodsInDb(clean, safeLimit, safeOffset);

  const cached = await loadFoodCatalogCached();
  if (cached) {
    return cached.entries.slice(safeOffset, safeOffset + safeLimit).map((e) => e.record);
  }

  try {
    const rows = (await sql`
      SELECT
        id::text AS id,
        name_en,
        name_ar,
        calories_kcal,
        protein_g,
        carbs_g,
        fat_g,
        fiber_g,
        serving_grams,
        serving_unit_en,
        serving_unit_ar,
        is_estimated,
        nutrition_data_status,
        confidence_level::text AS confidence_level
      FROM foods
      ORDER BY
        (CASE WHEN calories_kcal IS NOT NULL THEN 0 ELSE 1 END) ASC,
        is_estimated ASC,
        name_en ASC
      LIMIT ${safeLimit} OFFSET ${safeOffset}
    `) as Record<string, unknown>[];

    return rows.map(mapFoodRow);
  } catch {
    return [];
  }
}

/**
 * Returns all database foods with nutrition data from the cached catalog (sub-ms)
 * for contextual sport-specific food recommendations without ever fabricating values.
 */
export async function getAllFoodsForRecommendations(): Promise<FoodRecord[]> {
  const cached = await loadFoodCatalogCached();
  if (cached) {
    return cached.entries.map((e) => e.record);
  }

  try {
    const rows = (await sql`
      SELECT
        id::text AS id,
        name_en,
        name_ar,
        calories_kcal,
        protein_g,
        carbs_g,
        fat_g,
        fiber_g,
        serving_grams,
        serving_unit_en,
        serving_unit_ar,
        is_estimated,
        nutrition_data_status,
        confidence_level::text AS confidence_level
      FROM foods
      WHERE calories_kcal IS NOT NULL
      ORDER BY is_estimated ASC, name_en ASC
      LIMIT 600
    `) as Record<string, unknown>[];

    return rows.map(mapFoodRow);
  } catch {
    return [];
  }
}

const ARABIZI_FOOD_MAP: Record<string, string> = {
  man2oushe: "manousheh",
  man2ousheh: "manousheh",
  manoushe: "manousheh",
  manakish: "manousheh",
  zaatar: "zaatar",
  za3tar: "zaatar",
  tawook: "tawook",
  taouk: "tawook",
  tawoo2: "tawook",
  shawarma: "shawarma",
  shawerma: "shawarma",
  labneh: "labneh",
  labne: "labneh",
  hummus: "hummus",
  hommos: "hummus",
  falafel: "falafel",
  djaj: "chicken",
  dajaj: "chicken",
  farrouj: "chicken",
  riz: "rice",
  roz: "rice",
  khobz: "bread",
  khobez: "bread",
  kafta: "kafta",
  kibbeh: "kibbeh",
  kebbeh: "kibbeh",
  tabbouleh: "tabbouleh",
  taboule: "tabbouleh",
  fattoush: "fattoush",
  mjaddara: "mujaddara",
  mujaddara: "mujaddara",
  msakhan: "musakhan",
  musakhan: "musakhan",
  maqluba: "maqluba",
  knafeh: "knafeh",
  knefe: "knafeh",
  foul: "foul",
  ful: "foul",
  jibneh: "cheese",
  jebne: "cheese",
  beid: "egg",
  bayd: "egg",
  batata: "potato",
  salata: "salad",
  toum: "toum",
};

const ARABIC_SHORT_FOODS = new Set(["رز", "موز", "تين", "توت", "لبن", "جبن", "بيض", "خبز", "لحم", "سمك", "فول", "عدس", "حمص", "عسل", "تمر", "لوز", "جوز", "زيت"]);

const COMPOUND_PHRASES = [
  "صدر دجاج",
  "فروج مشوي",
  "شيش طاووق",
  "منقوشة زعتر",
  "منقوشه زعتر",
  "منقوشة جبنة",
  "منقوشه جبنه",
  "ورق عنب",
  "خبز عربي",
  "زيت زيتون",
  "شاورما دجاج",
  "شاورما لحمة",
  "كفتة مشوية",
  "لبنة بلدية",
  "بطاطا مقلية",
  "بطاطا مشوية",
  "chicken breast",
  "shish tawook",
  "zaatar manousheh",
  "cheese manousheh",
  "chicken shawarma",
  "olive oil",
  "arabic bread",
  "greek yogurt",
];

export function extractFoodKeywords(message: string): string[] {
  const stopWords = new Set([
    "i", "ate", "eat", "had", "for", "breakfast", "lunch", "dinner", "snack",
    "grams", "gram", "gr", "gm", "g", "kg", "ml", "cup", "cups", "piece", "pieces",
    "of", "the", "a", "an", "with", "and", "or", "in", "on", "to", "my", "is", "are",
    "how", "many", "much", "calories", "calorie", "kcal", "protein", "carbs", "fat",
    "please", "calculate", "log", "add", "track", "today", "meal", "food", "what", "about",
    "أكلت", "اكلت", "تناولت", "شربت", "فطور", "غداء", "عشاء", "سناك", "غرام", "جرام", "غم",
    "من", "في", "على", "مع", "عن", "كم", "قديش", "شو", "سعرة", "سعرات", "حرارية", "كالوري",
    "بدي", "اريد", "أريد", "حساب", "احسبلي", "احسب", "سجل", "سجلي", "وجبة", "وجبه", "اليوم",
    "بروتين", "كارب", "دهون", "قطعة", "حبة", "صحن", "كوب", "ملعقة", "akalt", "akalit", "kam", "so3ra",
  ]);

  const lower = message.toLowerCase();
  const normalized = normalizeArabicText(lower);
  const results: string[] = [];

  // 1. Capture high-value compound food phrases first
  for (const phrase of COMPOUND_PHRASES) {
    if (lower.includes(phrase) || normalized.includes(normalizeArabicText(phrase))) {
      results.push(phrase);
    }
  }

  // 2. Tokenize and map Arabizi + meaningful single keywords (including 2-char Arabic foods like رز)
  const tokens = lower
    .replace(/[0-9.,?!؟،:;()[\]{}"'\/\\+=-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  for (const rawTok of tokens) {
    const mapped = ARABIZI_FOOD_MAP[rawTok] || rawTok;
    if (stopWords.has(mapped) || stopWords.has(rawTok)) continue;
    if (mapped.length >= 3 || ARABIC_SHORT_FOODS.has(normalizeArabicText(mapped))) {
      if (!results.includes(mapped)) {
        results.push(mapped);
      }
    }
  }

  return results.slice(0, 6);
}
