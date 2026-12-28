import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  normalizeArabicText,
  normalizeEnglishText,
  damerauLevenshtein,
  buildIndexedEntryFromRecord,
  matchFoodsInCatalog,
  type FoodRecord,
  type IndexedFoodEntry,
} from "@/lib/nutrition/food-engine";
import {
  runNutritionOrchestrator,
  type PendingFoodConfirmation,
  type OrchestratorContext,
} from "@/lib/ai/orchestrator";

function makeFood(overrides: Partial<FoodRecord> & { id: string; name: string }): FoodRecord {
  return {
    nameAr: null,
    calories: 200,
    protein: 10,
    carbs: 25,
    fat: 8,
    fiber: 2,
    servingSizeGrams: 100,
    servingUnitEn: "100g",
    servingUnitAr: "100 غرام",
    isEstimated: false,
    hasNutritionData: true,
    nutritionDataStatus: "verified",
    confidenceLevel: "high",
    nutritionCompleteness: "verified",
    ...overrides,
  };
}

const SAMPLE_FOODS: Array<{ record: FoodRecord; altEn?: string; altAr?: string; keywords?: string }> = [
  {
    record: makeFood({
      id: "food-baklava",
      name: "Baklava",
      nameAr: "بقلاوة",
      calories: 428,
      protein: 6.7,
      carbs: 37.6,
      fat: 29.0,
      servingSizeGrams: 100,
    }),
    altEn: "baqlawa, baklawa",
    altAr: "بقلاوة بالفستق",
    keywords: "baklava sweet dessert",
  },
  {
    record: makeFood({
      id: "food-falafel",
      name: "Falafel",
      nameAr: "فلافل",
      calories: 333,
      protein: 13.3,
      carbs: 31.8,
      fat: 17.8,
      servingSizeGrams: 100,
    }),
    altEn: "taameya",
    altAr: "طعمية",
  },
  {
    record: makeFood({
      id: "food-shawarma",
      name: "Chicken Shawarma",
      nameAr: "شاورما دجاج",
      calories: 230,
      protein: 22,
      carbs: 15,
      fat: 9,
      servingSizeGrams: 100,
    }),
    altEn: "shawerma",
    altAr: "شاورما",
  },
  {
    record: makeFood({
      id: "food-chicken-breast",
      name: "Grilled Chicken Breast",
      nameAr: "صدر دجاج مشوي",
      calories: 165,
      protein: 31,
      carbs: 0,
      fat: 3.6,
      servingSizeGrams: 100,
    }),
    altEn: "chicken breast",
    altAr: "دجاج مشوي، صدر دجاج",
  },
  {
    record: makeFood({
      id: "food-manousheh",
      name: "Manousheh Zaatar",
      nameAr: "منقوشة زعتر",
      calories: 295,
      protein: 8.2,
      carbs: 39.0,
      fat: 11.8,
      servingSizeGrams: 100,
    }),
    altEn: "zaatar manousheh, manaeesh",
    altAr: "مناقيش زعتر",
  },
  {
    record: makeFood({
      id: "food-knafeh",
      name: "Knafeh with Cheese",
      nameAr: "كنافة بالجبنة",
      calories: 350,
      protein: 9.5,
      carbs: 44.0,
      fat: 15.2,
      servingSizeGrams: 100,
    }),
    altEn: "kunafa, knefe",
    altAr: "كنافة",
  },
  {
    record: makeFood({
      id: "food-rice",
      name: "White Rice Cooked",
      nameAr: "أرز أبيض مطبوخ",
      calories: 130,
      protein: 2.7,
      carbs: 28.2,
      fat: 0.3,
      servingSizeGrams: 100,
    }),
    altAr: "رز",
  },
  {
    record: makeFood({
      id: "food-burger-beef",
      name: "Beef Burger",
      nameAr: "برغر لحم",
      calories: 270,
      protein: 18,
      carbs: 22,
      fat: 12,
      servingSizeGrams: 100,
    }),
  },
  {
    record: makeFood({
      id: "food-burger-chicken",
      name: "Chicken Burger",
      nameAr: "برغر دجاج",
      calories: 245,
      protein: 19,
      carbs: 23,
      fat: 9,
      servingSizeGrams: 100,
    }),
  },
  {
    record: makeFood({
      id: "food-null-macros",
      name: "Traditional Halawa",
      nameAr: "حلاوة تقليدية",
      calories: null,
      protein: null,
      carbs: null,
      fat: null,
      hasNutritionData: false,
      nutritionDataStatus: "missing",
      nutritionCompleteness: "unknown",
    }),
  },
];

const SAMPLE_CATALOG: IndexedFoodEntry[] = SAMPLE_FOODS.map((f) =>
  buildIndexedEntryFromRecord(f.record, { altEn: f.altEn, altAr: f.altAr, keywords: f.keywords })
);

function baseContext(overrides: Partial<OrchestratorContext> = {}): OrchestratorContext {
  return {
    userMessage: "",
    locale: "ar",
    history: [],
    profile: {
      age: 26,
      sex: "male",
      heightCm: 178,
      weightKg: 76,
      goal: "maintain",
      activityLevel: "moderate",
      dailyCalorieTarget: 2400,
      dailyProteinTarget: 150,
      dailyCarbsTarget: 270,
      dailyFatTarget: 75,
      onboardingCompleted: true,
    },
    todayTotals: { calories: 600, protein: 45, carbs: 60, fat: 20, mealCount: 1 },
    pendingConfirmation: null,
    nowMs: Date.parse("2026-12-28T12:00:00.000Z"),
    requestId: "test-req-fuzzy",
    ...overrides,
  };
}

describe("Feature 1 — Fuzzy Food Matching Engine", () => {
  it("normalizes Arabic diacritics, Alef variants, Ta Marbuta, and Ya safely", () => {
    expect(normalizeArabicText("بَقْلاوَة")).toBe("بقلاوه");
    expect(normalizeArabicText("أرز   إبيض آكل")).toBe("ارز ابيض اكل");
    expect(normalizeArabicText("حلوى")).toBe("حلوي");
    expect(normalizeEnglishText("  Chicken!!  Breast ")).toBe("chicken breast");
  });

  it("computes Damerau-Levenshtein distance treating transpositions as 1 edit", () => {
    expect(damerauLevenshtein("بلقاوه", "بقلاوه")).toBe(1);
    expect(damerauLevenshtein("بقلوه", "بقلاوه")).toBe(1);
    expect(damerauLevenshtein("chickn", "chicken")).toBe(1);
  });

  it("gives strict priority to exact Arabic match over fuzzy matches", () => {
    const res = matchFoodsInCatalog("بقلاوة", SAMPLE_CATALOG, 5);
    expect(res.confidence).toBe("exact");
    expect(res.isSuggestion).toBe(false);
    expect(res.matches[0]?.food.id).toBe("food-baklava");
  });

  it("handles Arabic letter variations via normalized_exact without triggering fuzzy suggestion", () => {
    const res = matchFoodsInCatalog("بَقْلاوه", SAMPLE_CATALOG, 5);
    expect(res.confidence).toBe("normalized_exact");
    expect(res.isSuggestion).toBe(false);
    expect(res.matches[0]?.food.id).toBe("food-baklava");
  });

  it("matches Arabic spelling mistakes via high-confidence fuzzy matching", () => {
    const cases: Array<[string, string]> = [
      ["بلقاوة", "food-baklava"],
      ["بقلوة", "food-baklava"],
      ["فلافيل", "food-falafel"],
      ["شاورم", "food-shawarma"],
    ];
    for (const [typo, expectedId] of cases) {
      const res = matchFoodsInCatalog(typo, SAMPLE_CATALOG, 5);
      expect(res.isSuggestion).toBe(true);
      expect(["fuzzy_high", "fuzzy_ambiguous"]).toContain(res.confidence);
      expect(res.matches[0]?.food.id).toBe(expectedId);
    }
  });

  it("matches English spelling mistakes via fuzzy matching", () => {
    const res = matchFoodsInCatalog("chickn", SAMPLE_CATALOG, 5);
    expect(res.isSuggestion).toBe(true);
    expect(res.matches.length).toBeGreaterThan(0);
    expect(res.matches.some((m) => m.food.id === "food-chicken-breast")).toBe(true);
  });

  it("supports Arabizi / transliteration inputs across catalog", () => {
    const manousheh = matchFoodsInCatalog("man2oushe", SAMPLE_CATALOG, 5);
    expect(manousheh.matches[0]?.food.id).toBe("food-manousheh");

    const knafeh = matchFoodsInCatalog("knafeh", SAMPLE_CATALOG, 5);
    expect(knafeh.matches[0]?.food.id).toBe("food-knafeh");

    const djaj = matchFoodsInCatalog("djaj", SAMPLE_CATALOG, 5);
    expect(djaj.matches.some((m) => m.food.id === "food-chicken-breast")).toBe(true);

    const baklawa = matchFoodsInCatalog("baklawa", SAMPLE_CATALOG, 5);
    expect(baklawa.matches[0]?.food.id).toBe("food-baklava");
  });

  it("handles multi-word food names with typos", () => {
    const res = matchFoodsInCatalog("صدر دجج", SAMPLE_CATALOG, 5);
    expect(res.isSuggestion).toBe(true);
    expect(res.matches[0]?.food.id).toBe("food-chicken-breast");
  });

  it("returns empty no-match for empty, very short noisy, or unrelated queries", () => {
    expect(matchFoodsInCatalog("", SAMPLE_CATALOG).confidence).toBe("none");
    expect(matchFoodsInCatalog("   ", SAMPLE_CATALOG).matches).toHaveLength(0);
    expect(matchFoodsInCatalog("م", SAMPLE_CATALOG).confidence).toBe("none");
    expect(matchFoodsInCatalog("xyzqwerty123", SAMPLE_CATALOG).confidence).toBe("none");
    expect(matchFoodsInCatalog("شخشبشخشب", SAMPLE_CATALOG).matches).toHaveLength(0);
  });

  it("detects ambiguous fuzzy matches when multiple candidates have near-identical scores", () => {
    const res = matchFoodsInCatalog("برقر", SAMPLE_CATALOG, 5);
    expect(res.isSuggestion).toBe(true);
    expect(res.confidence).toBe("fuzzy_ambiguous");
    expect(res.matches.length).toBeGreaterThanOrEqual(2);
    expect(res.matches.length).toBeLessThanOrEqual(3);
  });
});

describe("Feature 2 — Intelligent Context-Aware Confirmation Flow", () => {
  const catalogById = new Map(SAMPLE_FOODS.map((f) => [f.record.id, f.record]));
  const searchFoodsWithResolutionFn = async (q: string, limit = 5) =>
    matchFoodsInCatalog(q, SAMPLE_CATALOG, limit);
  const getFoodByIdFn = async (id: string) => catalogById.get(id) ?? null;

  it("asks for confirmation on a misspelled food without logging or fabricating nutrition", async () => {
    const callGeminiFn = vi.fn();
    const out = await runNutritionOrchestrator(
      baseContext({ userMessage: "أكلت بلقاوة" }),
      { searchFoodsWithResolutionFn, getFoodByIdFn, callGeminiFn }
    );

    expect(out.structuredCard?.type).toBe("food_confirmation");
    expect(out.reply).toContain("بقلاوة");
    expect(out.reply).toContain("هل تقصد");
    expect(callGeminiFn).not.toHaveBeenCalled();

    const pending = out.structuredCard?.data as unknown as PendingFoodConfirmation;
    expect(pending.status).toBe("pending");
    expect(pending.consumedIntent).toBe(true);
    expect(pending.candidates[0].id).toBe("food-baklava");
  });

  it("resolves verified nutrition from DB on Arabic & English affirmative replies", async () => {
    const affirmativesAr = ["آه", "أيوه", "نعم", "صح", "تمام"];
    const pendingAr: PendingFoodConfirmation = {
      originalQuery: "بلقاوة",
      originalMessage: "أكلت 150 غرام بلقاوة",
      consumedIntent: true,
      quantityGrams: 150,
      mealType: "snack",
      candidates: [{ id: "food-baklava", name: "Baklava", nameAr: "بقلاوة" }],
      expiresAt: "2026-12-28T12:15:00.000Z",
      status: "pending",
    };

    for (const reply of affirmativesAr) {
      const out = await runNutritionOrchestrator(
        baseContext({ userMessage: reply, pendingConfirmation: pendingAr }),
        { searchFoodsWithResolutionFn, getFoodByIdFn }
      );
      expect(out.structuredCard?.type).toBe("meal_confirmation");
      expect(out.structuredCard?.data?.matchedFoodId).toBe("food-baklava");
      expect(out.structuredCard?.data?.source).toBe("verified_db");
      // 428 kcal * 1.5 = 642 kcal
      expect(out.structuredCard?.data?.calories).toBe(642);
      expect(out.structuredCard?.data?.quantityGrams).toBe(150);
    }

    const affirmativesEn = ["yes", "correct", "that's right"];
    const pendingEn: PendingFoodConfirmation = {
      ...pendingAr,
      originalQuery: "baklva",
      originalMessage: "I ate 100g baklva",
      quantityGrams: 100,
    };

    for (const reply of affirmativesEn) {
      const out = await runNutritionOrchestrator(
        baseContext({ locale: "en", userMessage: reply, pendingConfirmation: pendingEn }),
        { searchFoodsWithResolutionFn, getFoodByIdFn }
      );
      expect(out.structuredCard?.type).toBe("meal_confirmation");
      expect(out.structuredCard?.data?.calories).toBe(428);
      expect(out.structuredCard?.data?.source).toBe("verified_db");
    }
  });

  it("does NOT fabricate nutrition values if confirmed DB food has NULL calories/macros", async () => {
    const pendingNull: PendingFoodConfirmation = {
      originalQuery: "حلاوه",
      originalMessage: "أكلت حلاوه",
      consumedIntent: true,
      quantityGrams: 100,
      mealType: "snack",
      candidates: [{ id: "food-null-macros", name: "Traditional Halawa", nameAr: "حلاوة تقليدية" }],
      expiresAt: "2026-12-28T12:15:00.000Z",
      status: "pending",
    };

    const out = await runNutritionOrchestrator(
      baseContext({ userMessage: "نعم", pendingConfirmation: pendingNull }),
      { searchFoodsWithResolutionFn, getFoodByIdFn }
    );

    expect(out.structuredCard).toBeNull();
    expect(out.reply).toContain("حلاوة تقليدية");
    expect(out.reply).toContain("القيم الغذائية التفصيلية غير متوفرة");
  });

  it("cancels pending suggestion cleanly on negative replies without logging", async () => {
    const pending: PendingFoodConfirmation = {
      originalQuery: "بلقاوة",
      originalMessage: "أكلت بلقاوة",
      consumedIntent: true,
      quantityGrams: 100,
      mealType: "snack",
      candidates: [{ id: "food-baklava", name: "Baklava", nameAr: "بقلاوة" }],
      expiresAt: "2026-12-28T12:15:00.000Z",
      status: "pending",
    };

    const arCancel = await runNutritionOrchestrator(
      baseContext({ userMessage: "لا", pendingConfirmation: pending }),
      { searchFoodsWithResolutionFn, getFoodByIdFn }
    );
    expect(arCancel.structuredCard).toBeNull();
    expect(arCancel.reply).toContain("تم إلغاء الاقتراح");

    const enCancel = await runNutritionOrchestrator(
      baseContext({ locale: "en", userMessage: "no", pendingConfirmation: pending }),
      { searchFoodsWithResolutionFn, getFoodByIdFn }
    );
    expect(enCancel.structuredCard).toBeNull();
    expect(enCancel.reply.toLowerCase()).toContain("exact food name");
  });

  it("handles ambiguous suggestions by asking user to pick a specific option (not guessing on bare 'آه')", async () => {
    const step1 = await runNutritionOrchestrator(
      baseContext({ userMessage: "أكلت برقر" }),
      { searchFoodsWithResolutionFn, getFoodByIdFn }
    );
    expect(step1.structuredCard?.type).toBe("food_confirmation");
    const pending = step1.structuredCard?.data as unknown as PendingFoodConfirmation;
    expect(pending.candidates.length).toBe(2);

    // Bare "آه" must NOT guess among multiple candidates
    const vague = await runNutritionOrchestrator(
      baseContext({ userMessage: "آه", pendingConfirmation: pending }),
      { searchFoodsWithResolutionFn, getFoodByIdFn }
    );
    expect(vague.structuredCard?.type).toBe("food_confirmation");

    // Selecting by number "2" resolves candidate #2 accurately
    const picked = await runNutritionOrchestrator(
      baseContext({ userMessage: "2", pendingConfirmation: pending }),
      { searchFoodsWithResolutionFn, getFoodByIdFn }
    );
    expect(picked.structuredCard?.type).toBe("meal_confirmation");
    expect(picked.structuredCard?.data?.matchedFoodId).toBe(pending.candidates[1].id);
  });

  it("rejects expired pending suggestions and asks the user to re-enter the food name", async () => {
    const expiredPending: PendingFoodConfirmation = {
      originalQuery: "بلقاوة",
      originalMessage: "أكلت بلقاوة",
      consumedIntent: true,
      quantityGrams: 100,
      mealType: "snack",
      candidates: [{ id: "food-baklava", name: "Baklava", nameAr: "بقلاوة" }],
      expiresAt: "2026-12-28T11:30:00.000Z", // 30 minutes before nowMs
      status: "pending",
    };

    const out = await runNutritionOrchestrator(
      baseContext({
        userMessage: "نعم",
        pendingConfirmation: expiredPending,
        nowMs: Date.parse("2026-12-28T12:00:00.000Z"),
      }),
      { searchFoodsWithResolutionFn, getFoodByIdFn }
    );

    expect(out.structuredCard).toBeNull();
    expect(out.reply).toContain("انتهت صلاحية");
  });

  it("ignores pending confirmation when user changes topic or types a different food", async () => {
    const pending: PendingFoodConfirmation = {
      originalQuery: "بلقاوة",
      originalMessage: "أكلت بلقاوة",
      consumedIntent: true,
      quantityGrams: 100,
      mealType: "snack",
      candidates: [{ id: "food-baklava", name: "Baklava", nameAr: "بقلاوة" }],
      expiresAt: "2026-12-28T12:15:00.000Z",
      status: "pending",
    };

    const callGeminiFn = vi.fn().mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        reply: "تم حساب 200 غرام صدر دجاج مشوي من قاعدة بيانات ميزان.",
        card: null,
      }),
    });

    const out = await runNutritionOrchestrator(
      baseContext({
        userMessage: "أكلت 200 غرام صدر دجاج مشوي",
        pendingConfirmation: pending,
      }),
      { searchFoodsWithResolutionFn, getFoodByIdFn, callGeminiFn }
    );

    // Must resolve the new exact food (Chicken Breast), NOT Baklava!
    expect(out.structuredCard?.type).toBe("meal_confirmation");
    expect(out.structuredCard?.data?.matchedFoodId).toBe("food-chicken-breast");
    expect(out.structuredCard?.data?.calories).toBe(330);
  });

  it("prevents duplicate confirmations and isolates conversations without pending state", async () => {
    const callGeminiFn = vi.fn().mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        reply: "أهلاً بك! كيف أساعدك اليوم؟",
        card: null,
      }),
    });

    // Conversation B (or second turn after confirmation already consumed) has pendingConfirmation = null
    const out = await runNutritionOrchestrator(
      baseContext({ userMessage: "آه", pendingConfirmation: null }),
      { searchFoodsWithResolutionFn, getFoodByIdFn, callGeminiFn }
    );

    expect(out.structuredCard).toBeNull();
    expect(callGeminiFn).toHaveBeenCalledTimes(1);
  });

  it("preserves exact-match behavior with zero extra confirmation step", async () => {
    const callGeminiFn = vi.fn().mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        reply: "تم العثور على بقلاوة في قاعدة بيانات ميزان.",
        card: null,
      }),
    });

    const out = await runNutritionOrchestrator(
      baseContext({ userMessage: "أكلت 100 غرام بقلاوة" }),
      { searchFoodsWithResolutionFn, getFoodByIdFn, callGeminiFn }
    );

    expect(out.structuredCard?.type).toBe("meal_confirmation");
    expect(out.structuredCard?.data?.matchedFoodId).toBe("food-baklava");
    expect(out.structuredCard?.data?.calories).toBe(428);
  });
});

describe("Feature 1 & 2 — /api/foods Integration & 572-Food Catalog Performance", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns isSuggestion metadata cleanly from /api/foods endpoint", async () => {
    const foodEngine = await import("@/lib/nutrition/food-engine");
    const spy = vi.spyOn(foodEngine, "listFoodsWithMeta").mockImplementation(async (q) => {
      const res = matchFoodsInCatalog(q, SAMPLE_CATALOG, 24, 0);
      return {
        foods: res.matches.map((m) => m.food),
        isSuggestion: res.isSuggestion,
        matchConfidence: res.confidence,
      };
    });

    const { GET } = await import("@/app/api/foods/route");

    const exactRes = await GET(new Request("http://localhost:3000/api/foods?q=%D8%A8%D9%82%D9%84%D8%A7%D9%88%D8%A9"));
    const exactJson = await exactRes.json();
    expect(exactRes.status).toBe(200);
    expect(exactJson.isSuggestion).toBe(false);
    expect(exactJson.matchConfidence).toBe("exact");
    expect(exactJson.foods[0].id).toBe("food-baklava");

    const fuzzyRes = await GET(new Request("http://localhost:3000/api/foods?q=%D8%A8%D9%84%D9%82%D8%A7%D9%88%D8%A9"));
    const fuzzyJson = await fuzzyRes.json();
    expect(fuzzyRes.status).toBe(200);
    expect(fuzzyJson.isSuggestion).toBe(true);
    expect(fuzzyJson.matchConfidence).toBe("fuzzy_high");
    expect(fuzzyJson.foods[0].id).toBe("food-baklava");

    spy.mockRestore();
  });

  it("benchmarks fuzzy matching across a realistic 572-item catalog well within real-time latency", () => {
    const catalog572: IndexedFoodEntry[] = [...SAMPLE_CATALOG];
    for (let i = catalog572.length; i < 572; i++) {
      catalog572.push(
        buildIndexedEntryFromRecord(
          makeFood({
            id: `synthetic-${i}`,
            name: `Regional Dish Item ${i}`,
            nameAr: `طبق عربي رقم ${i}`,
          })
        )
      );
    }

    const queries = ["بقلاوة", "بلقاوة", "بقلوة", "فلافيل", "شاورم", "chickn", "man2oushe", "صدر دجج", "xyzqwerty"];
    const durationsMs: number[] = [];

    // Warm-up
    for (const q of queries) matchFoodsInCatalog(q, catalog572, 8);

    const iterations = 10;
    for (let iter = 0; iter < iterations; iter++) {
      for (const q of queries) {
        const start = performance.now();
        matchFoodsInCatalog(q, catalog572, 8);
        durationsMs.push(performance.now() - start);
      }
    }

    durationsMs.sort((a, b) => a - b);
    const avg = durationsMs.reduce((s, v) => s + v, 0) / durationsMs.length;
    const p95 = durationsMs[Math.floor(durationsMs.length * 0.95)];

    console.info(
      `[FUZZY_BENCHMARK_572] samples=${durationsMs.length} avg=${avg.toFixed(3)}ms p95=${p95.toFixed(3)}ms max=${durationsMs[durationsMs.length - 1].toFixed(3)}ms`
    );

    expect(catalog572.length).toBe(572);
    expect(avg).toBeLessThan(15);
    expect(p95).toBeLessThan(25);
  });
});
