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

export type FoodMatchType = "exact" | "normalized_exact" | "alias" | "fuzzy";

export type FoodMatchConfidence =
  | "exact"
  | "normalized_exact"
  | "alias"
  | "fuzzy_high"
  | "fuzzy_ambiguous"
  | "none";

export interface RankedFoodMatch {
  food: FoodRecord;
  matchType: FoodMatchType;
  score: number;
}

export interface FoodSearchResolution {
  query: string;
  confidence: FoodMatchConfidence;
  matches: RankedFoodMatch[];
  isSuggestion: boolean;
}

export interface IndexedFoodEntry {
  record: FoodRecord;
  nameEnLower: string;
  nameArLower: string;
  nameArNorm: string;
  nameEnTokens: string[];
  nameArTokens: string[];
  altEnLower: string;
  altArLower: string;
  altArNorm: string;
  altTokens: string[];
  keywordsLower: string;
  hasCalories: boolean;
}

/**
 * Normalizes Arabic text safely: strips diacritics (tashkeel) and tatweel,
 * unifies Alef variants (أ/إ/آ/ٱ -> ا), normalizes final ة -> ه and ى -> ي,
 * and collapses repeated whitespace without over-aggressively merging distinct letters.
 */
export function normalizeArabicText(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // strip tashkeel/diacritics + tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeEnglishText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeNormalized(text: string): string[] {
  return text
    .replace(/[()[\]{},.;:!?؟،"'/\\+=-]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) edit distance.
 * Treats adjacent character transpositions (e.g. "بلقاوة" <-> "بقلاوة") as 1 edit.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (a === b) return 0;

  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        d[i - 1][j] + 1, // deletion
        d[i][j - 1] + 1, // insertion
        d[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1); // transposition
      }
      d[i][j] = val;
    }
  }
  return d[m][n];
}

/**
 * Computes conservative fuzzy similarity between two normalized tokens in [0, 1].
 * Prevents false positives on very short words (<= 2 chars require exact match).
 */
export function computeTokenSimilarity(queryToken: string, targetToken: string): number {
  if (!queryToken || !targetToken) return 0;
  if (queryToken === targetToken) return 1.0;

  const qLen = queryToken.length;
  const tLen = targetToken.length;
  const maxLen = Math.max(qLen, tLen);

  // Guard against false matches on very short tokens (e.g., "رز" vs "موز")
  if (qLen <= 2 || tLen <= 2) return 0;

  // Strong prefix match (e.g., "شاورم" -> "شاورما" or "chick" -> "chicken")
  if (qLen >= 4 && targetToken.startsWith(queryToken) && qLen / tLen >= 0.72) {
    return 0.88 + 0.08 * (qLen / tLen);
  }
  if (tLen >= 4 && queryToken.startsWith(targetToken) && tLen / qLen >= 0.72) {
    return 0.84 + 0.08 * (tLen / qLen);
  }

  // Quick length-difference reject before DP
  const maxAllowedDist = maxLen <= 4 ? 1 : maxLen <= 7 ? 2 : 3;
  if (Math.abs(qLen - tLen) > maxAllowedDist) return 0;

  const dist = damerauLevenshtein(queryToken, targetToken);
  if (dist > maxAllowedDist) return 0;

  // For 3-char tokens, require same first character and distance 1 to avoid unrelated words
  if (qLen === 3 && (dist > 1 || queryToken[0] !== targetToken[0])) {
    return 0;
  }

  const sim = 1 - dist / maxLen;
  // Require meaningful similarity threshold
  if (sim < 0.65) return 0;

  // Small boost if first character matches (typical typo occurs inside or at end of word)
  return queryToken[0] === targetToken[0] ? Math.min(0.95, sim + 0.05) : sim;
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

export function buildIndexedEntryFromRecord(
  record: FoodRecord,
  extra?: { altEn?: string; altAr?: string; keywords?: string }
): IndexedFoodEntry {
  const nameEnLower = record.name.toLowerCase();
  const nameArLower = (record.nameAr || "").toLowerCase();
  const nameArNorm = normalizeArabicText(nameArLower);
  const altEnLower = (extra?.altEn || "").toLowerCase();
  const altArLower = (extra?.altAr || "").toLowerCase();
  const altArNorm = normalizeArabicText(altArLower);
  const keywordsLower = (extra?.keywords || "").toLowerCase();

  return {
    record,
    nameEnLower,
    nameArLower,
    nameArNorm,
    nameEnTokens: tokenizeNormalized(normalizeEnglishText(nameEnLower)),
    nameArTokens: tokenizeNormalized(nameArNorm),
    altEnLower,
    altArLower,
    altArNorm,
    altTokens: [
      ...tokenizeNormalized(normalizeEnglishText(altEnLower)),
      ...tokenizeNormalized(altArNorm),
      ...tokenizeNormalized(normalizeEnglishText(keywordsLower)),
    ],
    keywordsLower,
    hasCalories: record.calories !== null,
  };
}

function buildIndexedEntry(r: Record<string, unknown>): IndexedFoodEntry {
  const record = mapFoodRow(r);
  return buildIndexedEntryFromRecord(record, {
    altEn: String(r.alt_names_en || ""),
    altAr: String(r.alt_names_ar || ""),
    keywords: String(r.search_keywords || ""),
  });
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
  baklawa: "baklava",
  baqlawa: "baklava",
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

function stripArabicDefiniteArticle(tok: string): string {
  return tok.length >= 4 && tok.startsWith("ال") ? tok.slice(2) : tok;
}

function hasAllTokensExact(queryTokens: string[], targetTokens: string[]): boolean {
  if (queryTokens.length === 0 || targetTokens.length === 0) return false;
  const targetSet = new Set<string>();
  for (const t of targetTokens) {
    targetSet.add(t);
    const stripped = stripArabicDefiniteArticle(t);
    if (stripped !== t) targetSet.add(stripped);
  }
  return queryTokens.every((qt) => {
    if (targetSet.has(qt)) return true;
    const stripped = stripArabicDefiniteArticle(qt);
    return stripped !== qt && targetSet.has(stripped);
  });
}

/**
 * Shared pure matching engine used by BOTH `/foods` and AI Chat.
 * Priority:
 * 1. Exact match
 * 2. Normalized exact / whole-word token match
 * 3. Alias / transliteration / keyword match
 * 4. High-confidence fuzzy match (Damerau-Levenshtein + multi-word token similarity)
 * 5. Ambiguous fuzzy matches (multiple close candidates)
 * 6. No reliable match
 */
export function matchFoodsInCatalog(
  rawQuery: string,
  entries: IndexedFoodEntry[],
  limit = 8,
  offset = 0
): FoodSearchResolution {
  const clean = rawQuery.trim().slice(0, 80);
  if (!clean || clean.length < 2) {
    return { query: clean, confidence: "none", matches: [], isSuggestion: false };
  }

  const safeLimit = Math.min(50, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 8));
  const safeOffset = Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0);

  const cleanLower = clean.toLowerCase();
  const normArabic = normalizeArabicText(cleanLower);
  const normEnglish = normalizeEnglishText(cleanLower);
  const queryArTokens = tokenizeNormalized(normArabic);
  const queryEnTokens = tokenizeNormalized(normEnglish);
  const mappedAlias = ARABIZI_FOOD_MAP[cleanLower] || ARABIZI_FOOD_MAP[normEnglish] || null;
  const aliasTokens = tokenizeNormalized(cleanLower).map((t) => ARABIZI_FOOD_MAP[t] || t);
  const mappedPhrase = aliasTokens.join(" ");
  const hasTransliteration =
    Boolean(mappedAlias) || (mappedPhrase.length > 0 && mappedPhrase !== cleanLower && mappedPhrase !== normEnglish);

  const directHits: { entry: IndexedFoodEntry; matchType: FoodMatchType; rank: number; score: number }[] = [];

  for (const entry of entries) {
    const entryEnNorm = normalizeEnglishText(entry.nameEnLower);
    const matchesWholeNameAr =
      queryArTokens.length > 0 && hasAllTokensExact(queryArTokens, entry.nameArTokens);
    const matchesWholeNameEn =
      queryEnTokens.length > 0 && hasAllTokensExact(queryEnTokens, entry.nameEnTokens);
    const matchesWholeAlt =
      (queryArTokens.length > 0 && hasAllTokensExact(queryArTokens, entry.altTokens)) ||
      (queryEnTokens.length > 0 && hasAllTokensExact(queryEnTokens, entry.altTokens));

    if (entry.nameEnLower === cleanLower || entry.nameArLower === cleanLower) {
      directHits.push({ entry, matchType: "exact", rank: 0, score: 1.0 });
    } else if (
      (normArabic && entry.nameArNorm === normArabic) ||
      (normArabic && stripArabicDefiniteArticle(normArabic) === entry.nameArNorm) ||
      (normEnglish && entryEnNorm === normEnglish)
    ) {
      directHits.push({ entry, matchType: "normalized_exact", rank: 1, score: 0.98 });
    } else if (matchesWholeNameAr || matchesWholeNameEn) {
      directHits.push({ entry, matchType: "normalized_exact", rank: 2, score: 0.94 });
    } else if (
      matchesWholeAlt ||
      (mappedAlias &&
        (hasAllTokensExact([mappedAlias], entry.nameEnTokens) ||
          hasAllTokensExact([mappedAlias], entry.altTokens))) ||
      (hasTransliteration &&
        aliasTokens.length > 0 &&
        (hasAllTokensExact(aliasTokens, entry.nameEnTokens) ||
          hasAllTokensExact(aliasTokens, entry.altTokens)))
    ) {
      directHits.push({ entry, matchType: "alias", rank: 3, score: 0.9 });
    }
  }

  // Exact / normalized / alias hits ALWAYS take priority over fuzzy suggestions
  if (directHits.length > 0) {
    directHits.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const calDiff = (a.entry.hasCalories ? 0 : 1) - (b.entry.hasCalories ? 0 : 1);
      if (calDiff !== 0) return calDiff;
      const estDiff = (a.entry.record.isEstimated ? 1 : 0) - (b.entry.record.isEstimated ? 1 : 0);
      if (estDiff !== 0) return estDiff;
      return a.entry.nameEnLower.localeCompare(b.entry.nameEnLower);
    });

    const topType = directHits[0].matchType;
    const confidence: FoodMatchConfidence =
      topType === "exact"
        ? "exact"
        : topType === "normalized_exact"
        ? "normalized_exact"
        : "alias";

    return {
      query: clean,
      confidence,
      matches: directHits.slice(safeOffset, safeOffset + safeLimit).map((h) => ({
        food: h.entry.record,
        matchType: h.matchType,
        score: h.score,
      })),
      isSuggestion: false,
    };
  }

  // Stage 4–5: Fuzzy fallback (only when no exact/normalized/alias match exists)
  const isArabicQuery = /[\u0600-\u06FF]/.test(clean);
  const queryTokens = isArabicQuery
    ? tokenizeNormalized(normArabic)
    : tokenizeNormalized(mappedPhrase || normEnglish);

  // Reject empty or very short (< 3 chars) queries from fuzzy guessing
  const meaningfulTokens = queryTokens.filter((t) => t.length >= 3);
  if (meaningfulTokens.length === 0) {
    return { query: clean, confidence: "none", matches: [], isSuggestion: false };
  }

  const fuzzyHits: { entry: IndexedFoodEntry; score: number }[] = [];

  for (const entry of entries) {
    const primaryTokens = isArabicQuery ? entry.nameArTokens : entry.nameEnTokens;
    const secondaryTokens = entry.altTokens;

    let totalBest = 0;
    let matchedCount = 0;

    for (const qTok of meaningfulTokens) {
      let bestTokScore = 0;

      // Full-phrase similarity for single-word queries against single-word names
      if (meaningfulTokens.length === 1) {
        const wholeTarget = isArabicQuery ? entry.nameArNorm : normalizeEnglishText(entry.nameEnLower);
        if (wholeTarget && !wholeTarget.includes(" ")) {
          bestTokScore = Math.max(bestTokScore, computeTokenSimilarity(qTok, wholeTarget));
        }
      }

      for (const tTok of primaryTokens) {
        const s = computeTokenSimilarity(qTok, tTok);
        if (s > bestTokScore) bestTokScore = s;
      }

      for (const aTok of secondaryTokens) {
        const s = computeTokenSimilarity(qTok, aTok) * 0.94;
        if (s > bestTokScore) bestTokScore = s;
      }

      if (bestTokScore >= 0.65) {
        matchedCount += 1;
        totalBest += bestTokScore;
      }
    }

    if (matchedCount === 0) continue;

    // For multi-word queries, require at least half of query tokens to match cleanly
    const coverage = matchedCount / meaningfulTokens.length;
    if (meaningfulTokens.length > 1 && coverage < 0.5) continue;

    const avgScore = totalBest / meaningfulTokens.length;
    const finalScore = Math.round(avgScore * (0.85 + 0.15 * coverage) * 1000) / 1000;

    if (finalScore >= 0.66) {
      fuzzyHits.push({ entry, score: finalScore });
    }
  }

  if (fuzzyHits.length === 0) {
    return { query: clean, confidence: "none", matches: [], isSuggestion: false };
  }

  fuzzyHits.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.001) return b.score - a.score;
    const calDiff = (a.entry.hasCalories ? 0 : 1) - (b.entry.hasCalories ? 0 : 1);
    if (calDiff !== 0) return calDiff;
    const estDiff = (a.entry.record.isEstimated ? 1 : 0) - (b.entry.record.isEstimated ? 1 : 0);
    if (estDiff !== 0) return estDiff;
    return a.entry.nameEnLower.localeCompare(b.entry.nameEnLower);
  });

  const topScore = fuzzyHits[0].score;
  const secondScore = fuzzyHits[1]?.score ?? 0;

  // High confidence: strong top score (>= 0.72) and either unique or clearly separated from #2
  // Ambiguous: multiple foods with very close scores (within 0.04) or moderate confidence (0.66–0.72)
  const closeCompetitors = fuzzyHits.filter((h) => topScore - h.score <= 0.04).length;
  const confidence: FoodMatchConfidence =
    topScore >= 0.72 && (closeCompetitors === 1 || topScore - secondScore >= 0.05)
      ? "fuzzy_high"
      : "fuzzy_ambiguous";

  return {
    query: clean,
    confidence,
    matches: fuzzyHits.slice(safeOffset, safeOffset + safeLimit).map((h) => ({
      food: h.entry.record,
      matchType: "fuzzy",
      score: h.score,
    })),
    isSuggestion: true,
  };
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
 * Shared resolution entrypoint for BOTH `/foods` and AI Chat.
 * Reuses the cached 572-food catalog in production/staging (<1ms, zero extra DB queries).
 */
export async function searchFoodsWithResolution(
  query: string,
  limit = 8,
  offset = 0
): Promise<FoodSearchResolution> {
  const clean = query.trim().slice(0, 80);
  if (!clean) {
    return { query: clean, confidence: "none", matches: [], isSuggestion: false };
  }

  const cached = await loadFoodCatalogCached();
  if (cached) {
    return matchFoodsInCatalog(clean, cached.entries, limit, offset);
  }

  // Test/uncached fallback: run existing parameterized SQL search first; if empty, load catalog once for fuzzy match
  const safeLimit = Math.min(50, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 8));
  const safeOffset = Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0);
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

    if (rows.length > 0) {
      const mapped = rows.map(mapFoodRow);
      return {
        query: clean,
        confidence: "normalized_exact",
        matches: mapped.map((f) => ({ food: f, matchType: "normalized_exact", score: 0.95 })),
        isSuggestion: false,
      };
    }

    // Fuzzy fallback when SQL exact search finds nothing
    const allRows = (await sql`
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
      LIMIT 650
    `) as Record<string, unknown>[];

    return matchFoodsInCatalog(clean, allRows.map(buildIndexedEntry), safeLimit, safeOffset);
  } catch {
    return { query: clean, confidence: "none", matches: [], isSuggestion: false };
  }
}

/**
 * Searches the real Neon `foods` table using the shared cached matcher (exact priority + fuzzy fallback).
 */
export async function searchFoodsInDb(query: string, limit = 8, offset = 0): Promise<FoodRecord[]> {
  const res = await searchFoodsWithResolution(query, limit, offset);
  return res.matches.map((m) => m.food);
}

export async function listFoodsWithMeta(
  search: string,
  limit = 24,
  offset = 0
): Promise<{
  foods: FoodRecord[];
  isSuggestion: boolean;
  matchConfidence: FoodMatchConfidence;
}> {
  const safeLimit = Math.min(50, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 24));
  const safeOffset = Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0);
  const clean = search.trim().slice(0, 80);

  if (clean) {
    const res = await searchFoodsWithResolution(clean, safeLimit, safeOffset);
    return {
      foods: res.matches.map((m) => m.food),
      isSuggestion: res.isSuggestion,
      matchConfidence: res.confidence,
    };
  }

  const cached = await loadFoodCatalogCached();
  if (cached) {
    return {
      foods: cached.entries.slice(safeOffset, safeOffset + safeLimit).map((e) => e.record),
      isSuggestion: false,
      matchConfidence: "exact",
    };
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

    return {
      foods: rows.map(mapFoodRow),
      isSuggestion: false,
      matchConfidence: "exact",
    };
  } catch {
    return { foods: [], isSuggestion: false, matchConfidence: "none" };
  }
}

export async function listFoodsFromDb(search: string, limit = 24, offset = 0): Promise<FoodRecord[]> {
  const res = await listFoodsWithMeta(search, limit, offset);
  return res.foods;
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

const ARABIC_SHORT_FOODS = new Set([
  "رز", "موز", "تين", "توت", "لبن", "جبن", "بيض", "خبز", "لحم", "سمك", "فول", "عدس", "حمص", "عسل", "تمر", "لوز", "جوز", "زيت",
]);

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
    "drank", "drink", "just", "some", "have", "want",
    "أكلت", "اكلت", "تناولت", "شربت", "فطرت", "تغديت", "تعشيت", "فطور", "غداء", "عشاء", "سناك", "غرام", "جرام", "غم",
    "من", "في", "على", "مع", "عن", "كم", "قديش", "شو", "سعرة", "سعرات", "حرارية", "كالوري",
    "بدي", "اريد", "أريد", "حساب", "احسبلي", "احسب", "سجل", "سجلي", "وجبة", "وجبه", "اليوم",
    "بروتين", "كارب", "دهون", "قطعة", "حبة", "صحن", "كوب", "ملعقة", "أنا", "انا", "akalt", "akalit", "kam", "so3ra",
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
