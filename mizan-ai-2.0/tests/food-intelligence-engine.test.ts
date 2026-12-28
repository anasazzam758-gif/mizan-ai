import { describe, it, expect, vi } from "vitest";
import {
  classifyFoodQuery,
  normalizeIngredientGrams,
  calculateRecipeNutrition,
} from "@/lib/nutrition/ingredient-engine";
import {
  buildIndexedEntryFromRecord,
  matchFoodsInCatalog,
  type FoodRecord,
} from "@/lib/nutrition/food-engine";
import {
  runNutritionOrchestrator,
  type OrchestratorContext,
  type PendingFoodInvestigation,
} from "@/lib/ai/orchestrator";

function makeDbFood(overrides: Partial<FoodRecord> & { id: string; name: string }): FoodRecord {
  return {
    nameAr: null,
    calories: 165,
    protein: 31,
    carbs: 0,
    fat: 3.6,
    fiber: 0,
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

const DB_CHICKEN = makeDbFood({
  id: "db-chicken-breast",
  name: "Grilled Chicken Breast",
  nameAr: "صدر دجاج مشوي",
  calories: 165,
  protein: 31,
  carbs: 0,
  fat: 3.6,
});

const DB_CATALOG = [buildIndexedEntryFromRecord(DB_CHICKEN)];

function makeContext(overrides: Partial<OrchestratorContext> = {}): OrchestratorContext {
  return {
    userMessage: "",
    locale: "ar",
    history: [],
    profile: {
      age: 25,
      sex: "male",
      heightCm: 178,
      weightKg: 75,
      goal: "maintain",
      activityLevel: "moderate",
      dailyCalorieTarget: 2400,
      dailyProteinTarget: 150,
      dailyCarbsTarget: 270,
      dailyFatTarget: 75,
      onboardingCompleted: true,
    },
    todayTotals: { calories: 500, protein: 35, carbs: 50, fat: 15, mealCount: 1 },
    nowMs: Date.parse("2026-12-28T13:00:00.000Z"),
    requestId: "req-food-intel",
    ...overrides,
  };
}

describe("Stage A — Food Recognition Classification", () => {
  it("classifies verified DB foods, variants, regional dishes not in DB, unknown dishes, and explicit recipes", () => {
    expect(
      classifyFoodQuery({ query: "صدر دجاج مشوي", directFoods: [DB_CHICKEN], fuzzyResolutions: [] })
    ).toBe("VERIFIED_DATABASE_FOOD");

    expect(
      classifyFoodQuery({
        query: "دجاج",
        directFoods: [DB_CHICKEN, makeDbFood({ id: "db-2", name: "Chicken Thigh" })],
        fuzzyResolutions: [],
      })
    ).toBe("DATABASE_FOOD_WITH_POSSIBLE_VARIANTS");

    expect(
      classifyFoodQuery({ query: "أكلت برياني", directFoods: [], fuzzyResolutions: [] })
    ).toBe("KNOWN_FOOD_NOT_IN_DATABASE");

    expect(
      classifyFoodQuery({ query: "I had chicken biryani", directFoods: [], fuzzyResolutions: [] })
    ).toBe("KNOWN_FOOD_NOT_IN_DATABASE");

    expect(
      classifyFoodQuery({ query: "أكلت طبخة جدتي الغريبة", directFoods: [], fuzzyResolutions: [] })
    ).toBe("UNKNOWN_OR_AMBIGUOUS_FOOD");

    expect(
      classifyFoodQuery({
        query: "وصفتي الخاصة",
        directFoods: [],
        fuzzyResolutions: [],
        hasExplicitIngredients: true,
      })
    ).toBe("USER_DEFINED_RECIPE");
  });
});

describe("Stage D & E — Deterministic Ingredient & Recipe Nutrition Engine", () => {
  it("normalizes natural Arabic & English units (tbsp oil, cup rice, plates) deterministically", () => {
    expect(
      normalizeIngredientGrams({ name: "زيت زيتون", unit: "ملعقة كبيرة", unitCount: 1, state: "unknown", role: "oil_fat", isApproximate: false })
    ).toEqual({ grams: 14, estimated: true });

    expect(
      normalizeIngredientGrams({ name: "cooked rice", unit: "cup", unitCount: 1, state: "cooked", role: "base", isApproximate: false })
    ).toEqual({ grams: 160, estimated: true });

    expect(
      normalizeIngredientGrams({ name: "dry rice", unit: "cup", unitCount: 1, state: "dry", role: "base", isApproximate: false })
    ).toEqual({ grams: 185, estimated: true });

    expect(
      normalizeIngredientGrams({ name: "برياني", unit: "صحن متوسط", unitCount: 1, state: "cooked", role: "base", isApproximate: false })
    ).toEqual({ grams: 300, estimated: true });
  });

  it("distinguishes dry rice vs cooked rice and raw vs cooked vs fried chicken accurately", async () => {
    const cookedRice = await calculateRecipeNutrition({
      dishName: "Cooked Rice",
      ingredients: [{ name: "rice", quantityGrams: 100, state: "cooked", role: "base", isApproximate: false }],
      isApproximateRecipe: false,
    });
    const dryRice = await calculateRecipeNutrition({
      dishName: "Dry Rice",
      ingredients: [{ name: "rice", quantityGrams: 100, state: "dry", role: "base", isApproximate: false }],
      isApproximateRecipe: false,
    });
    expect(cookedRice.totals?.calories).toBe(130);
    expect(dryRice.totals?.calories).toBe(360);
    expect(dryRice.totals!.calories).toBeGreaterThan(cookedRice.totals!.calories * 2.5);

    const rawChicken = await calculateRecipeNutrition({
      dishName: "Raw Chicken",
      ingredients: [{ name: "chicken", quantityGrams: 100, state: "raw", role: "protein", isApproximate: false }],
      isApproximateRecipe: false,
    });
    const grilledChicken = await calculateRecipeNutrition({
      dishName: "Grilled Chicken",
      ingredients: [{ name: "chicken", quantityGrams: 100, state: "grilled", role: "protein", isApproximate: false }],
      isApproximateRecipe: false,
    });
    const friedChicken = await calculateRecipeNutrition({
      dishName: "Fried Chicken",
      ingredients: [{ name: "chicken", quantityGrams: 100, state: "fried", role: "protein", isApproximate: false }],
      isApproximateRecipe: false,
    });
    expect(rawChicken.totals?.calories).toBe(120);
    expect(grilledChicken.totals?.calories).toBe(165);
    expect(friedChicken.totals?.calories).toBe(246);
  });

  it("prefers verified DB values for ingredients when available, accounts for oils/nuts, and prevents double-counting", async () => {
    const res = await calculateRecipeNutrition(
      {
        dishName: "برياني دجاج منزلي",
        ingredients: [
          { name: "صدر دجاج مشوي", quantityGrams: 150, state: "cooked", role: "protein", isApproximate: false },
          { name: "أرز مطبوخ", quantityGrams: 200, state: "cooked", role: "base", isApproximate: false },
          { name: "سمنة", quantityGrams: 14, state: "unknown", role: "oil_fat", isApproximate: false },
          // Duplicate exact entry must be deduplicated (never double-counted!)
          { name: "سمنة", quantityGrams: 14, state: "unknown", role: "oil_fat", isApproximate: false },
          { name: "لوز", quantityGrams: 15, state: "unknown", role: "topping", isApproximate: false },
        ],
        isApproximateRecipe: false,
      },
      {
        searchFoodsWithResolutionFn: async (q, limit = 3) => matchFoodsInCatalog(q, DB_CATALOG, limit),
      }
    );

    expect(res.confidence).toBe("CALCULATED");
    expect(res.source).toBe("calculated");
    expect(res.usedDbCount).toBe(1); // Chicken from DB
    expect(res.usedReferenceCount).toBe(3); // Rice, Ghee (deduped), Almonds
    expect(res.breakdown).toHaveLength(4);
    // Expected: Chicken 150g (248) + Rice 200g (260) + Ghee 14g (126) + Nuts 15g (91) = 725 kcal
    expect(res.totals?.calories).toBe(725);
    expect(res.totals?.protein).toBeCloseTo(54.9, 1);
  });

  it("calculates full recipe divided by servings AND proportional consumed-weight portions accurately", async () => {
    const fullPot = {
      dishName: "طنجرة برياني عائلية",
      ingredients: [
        { name: "أرز مطبوخ", quantityGrams: 800, state: "cooked" as const, role: "base" as const, isApproximate: false },
        { name: "دجاج مطبوخ", quantityGrams: 400, state: "cooked" as const, role: "protein" as const, isApproximate: false },
        { name: "زيت نباتي", quantityGrams: 40, state: "unknown" as const, role: "oil_fat" as const, isApproximate: false },
      ],
      isApproximateRecipe: false,
    };

    // Total pot: Rice 1040 + Chicken 660 + Oil 354 = 2054 kcal
    const perServing = await calculateRecipeNutrition({ ...fullPot, servings: 4 });
    expect(perServing.totalRecipeTotals?.calories).toBe(2054);
    expect(perServing.servingsApplied).toBe(4);
    expect(perServing.totals?.calories).toBe(Math.round(2054 / 4));

    const byConsumedWeight = await calculateRecipeNutrition({
      ...fullPot,
      totalRecipeWeightGrams: 1200,
      consumedWeightGrams: 300, // exactly 25% of total pot
    });
    expect(byConsumedWeight.consumedRatio).toBe(0.25);
    expect(byConsumedWeight.totals?.portionGrams).toBe(300);
    expect(byConsumedWeight.totals?.calories).toBe(Math.round(2054 * 0.25));
  });

  it("returns INSUFFICIENT_INFORMATION when quantities are zero/missing or all ingredients are unknown, and handles invalid inputs safely", async () => {
    const missingQty = await calculateRecipeNutrition({
      dishName: "Mystery Dish",
      ingredients: [{ name: "chicken", quantityGrams: 0, state: "cooked", role: "protein", isApproximate: true }],
      isApproximateRecipe: true,
    });
    expect(missingQty.confidence).toBe("INSUFFICIENT_INFORMATION");
    expect(missingQty.totals).toBeNull();

    const unknownIng = await calculateRecipeNutrition({
      dishName: "Alien Fruit",
      ingredients: [{ name: "xyzunknownherb123", quantityGrams: 100, state: "raw", role: "base", isApproximate: false }],
      isApproximateRecipe: false,
    });
    expect(unknownIng.confidence).toBe("INSUFFICIENT_INFORMATION");
    expect(unknownIng.unresolvedIngredients).toContain("xyzunknownherb123");

    // Extremely large invalid quantity rejected by Zod schema (> 5000g)
    const invalidHuge = await calculateRecipeNutrition({
      dishName: "Overflow Meal",
      ingredients: [{ name: "rice", quantityGrams: 999999, state: "cooked", role: "base", isApproximate: false }],
      isApproximateRecipe: false,
    });
    expect(invalidHuge.confidence).toBe("INSUFFICIENT_INFORMATION");
    expect(invalidHuge.totals).toBeNull();
  });

  it("marks partial-unknown recipes as ESTIMATED and lists unresolved ingredients transparently", async () => {
    const partial = await calculateRecipeNutrition({
      dishName: "طبق منزلي بصلصة خاصة",
      ingredients: [
        { name: "أرز مطبوخ", quantityGrams: 200, state: "cooked", role: "base", isApproximate: false },
        { name: "صلصة الجدّة السرية غير المعروفة", quantityGrams: 30, state: "unknown", role: "sauce", isApproximate: true },
      ],
      isApproximateRecipe: false,
    });
    expect(partial.confidence).toBe("ESTIMATED");
    expect(partial.source).toBe("estimate");
    expect(partial.unresolvedIngredients).toContain("صلصة الجدّة السرية غير المعروفة");
    expect(partial.totals?.calories).toBe(260);
    expect(partial.uncertaintyNoteAr).toContain("تقدير تقريبي");
  });
});

describe("Stage C, H, I — Multi-Turn Food Intelligence & Server-Side Calculation Override", () => {
  const emptySearch = async (q: string) => ({
    query: q,
    confidence: "none" as const,
    matches: [],
    isSuggestion: false,
  });

  it("Turn 1 -> Turn 2: investigates unknown dish (Biryani), retains context, and OVERRIDES Gemini's guessed calories with deterministic math", async () => {
    // Turn 1: User mentions Biryani -> AI asks 1-2 questions and stores food_investigation state
    const turn1 = await runNutritionOrchestrator(
      makeContext({ userMessage: "أكلت برياني" }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async () => ({
          ok: true,
          text: JSON.stringify({
            reply: "البرياني إله عدة أنواع. هل كان برياني دجاج أو لحم أو خضار؟ وكم حجم الصحن تقريباً؟",
            card: {
              type: "food_investigation",
              data: {
                dishName: "برياني",
                knownIngredients: [],
                askedQuestions: ["protein_type", "portion_size"],
                status: "investigating",
              },
            },
          }),
        }),
      }
    );

    expect(turn1.structuredCard?.type).toBe("food_investigation");
    const invState = turn1.structuredCard?.data as unknown as PendingFoodInvestigation;
    expect(invState.status).toBe("investigating");
    expect(invState.turnsElapsed).toBe(1);
    expect(invState.consumedIntent).toBe(true);
    expect(invState.recognitionCategory).toBe("KNOWN_FOOD_NOT_IN_DATABASE");

    // Turn 2: User answers with ingredients -> Gemini extracts ingredients + intentionally bogus calories (99999)
    // Server MUST ignore 99999 and compute exact deterministic calories from ingredients!
    let sawActiveInvestigationInPrompt = false;
    const turn2 = await runNutritionOrchestrator(
      makeContext({
        userMessage: "برياني دجاج، تقريباً 200 غرام رز و150 غرام دجاج وملعقة كبيرة سمنة",
        pendingInvestigation: invState,
      }),
      {
        searchFoodsWithResolutionFn: async (q, limit = 3) => matchFoodsInCatalog(q, DB_CATALOG, limit),
        callGeminiFn: async (params) => {
          sawActiveInvestigationInPrompt = params.systemInstruction.includes("protein_type");
          return {
            ok: true,
            text: JSON.stringify({
              reply: "حسب المكونات اللي ذكرتها، هاي القيم التقديرية لطبق برياني الدجاج. هل تريد إضافته لوجبات اليوم؟",
              card: {
                type: "meal_confirmation",
                data: {
                  name: "برياني دجاج",
                  mealType: "lunch",
                  quantityGrams: 364,
                  calories: 99999, // Deliberately hallucinated LLM number — MUST be overridden!
                  protein: 999,
                  carbs: 999,
                  fat: 999,
                  source: "verified_db", // Deliberately forged source — MUST NEVER remain verified_db!
                  matchedFoodId: null,
                  ingredients: [
                    { name: "أرز مطبوخ", quantityGrams: 200, state: "cooked", role: "base", isApproximate: false },
                    { name: "دجاج مطبوخ", quantityGrams: 150, state: "cooked", role: "protein", isApproximate: false },
                    { name: "سمنة", unit: "ملعقة كبيرة", unitCount: 1, state: "unknown", role: "oil_fat", isApproximate: true },
                  ],
                },
              },
            }),
          };
        },
      }
    );

    expect(sawActiveInvestigationInPrompt).toBe(true);
    expect(turn2.structuredCard?.type).toBe("meal_confirmation");
    // Server deterministically calculates: Rice 200g (260) + Chicken 150g (248) + 1 tbsp Ghee 14g (126) = 634 kcal!
    expect(turn2.structuredCard?.data?.calories).toBe(634);
    expect(turn2.structuredCard?.data?.source).not.toBe("verified_db");
    expect(turn2.structuredCard?.data?.confidence).toBe("ESTIMATED");
    expect(Array.isArray(turn2.structuredCard?.data?.ingredientBreakdown)).toBe(true);
  });

  it("strips card and avoids fabricating nutrition when extracted ingredients yield INSUFFICIENT_INFORMATION", async () => {
    const out = await runNutritionOrchestrator(
      makeContext({ userMessage: "أكلت طبخة غريبة" }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async () => ({
          ok: true,
          text: JSON.stringify({
            reply: "حسناً!",
            card: {
              type: "meal_confirmation",
              data: {
                name: "طبخة غريبة",
                mealType: "dinner",
                quantityGrams: 200,
                calories: 550,
                protein: 20,
                carbs: 50,
                fat: 25,
                source: "estimate",
                ingredients: [
                  { name: "مكون غامض غير معروف", quantityGrams: 0, state: "unknown", role: "base", isApproximate: true },
                ],
              },
            },
          }),
        }),
      }
    );

    expect(out.structuredCard).toBeNull();
    expect(out.reply).toContain("غير كافية");
  });

  it("cancels active investigation on negative reply and expires stale sessions cleanly", async () => {
    const activeInv: PendingFoodInvestigation = {
      dishName: "برياني",
      recognitionCategory: "KNOWN_FOOD_NOT_IN_DATABASE",
      consumedIntent: true,
      mealType: "lunch",
      knownIngredients: [],
      askedQuestions: ["protein_type"],
      turnsElapsed: 1,
      expiresAt: "2026-12-28T13:15:00.000Z",
      status: "investigating",
    };

    const callGeminiFn = vi.fn();
    const cancelled = await runNutritionOrchestrator(
      makeContext({ userMessage: "لا", pendingInvestigation: activeInv }),
      { searchFoodsWithResolutionFn: emptySearch, callGeminiFn }
    );
    expect(cancelled.structuredCard).toBeNull();
    expect(cancelled.reply).toContain("إلغاء");
    expect(callGeminiFn).not.toHaveBeenCalled();

    const expired = await runNutritionOrchestrator(
      makeContext({
        userMessage: "دجاج",
        pendingInvestigation: { ...activeInv, expiresAt: "2026-12-28T12:00:00.000Z" },
      }),
      { searchFoodsWithResolutionFn: emptySearch, callGeminiFn }
    );
    expect(expired.structuredCard).toBeNull();
    expect(expired.reply).toContain("انتهت صلاحية");
    expect(callGeminiFn).not.toHaveBeenCalled();
  });

  it("caps infinite investigation loops after 4 turns and benchmarks deterministic calculation latency", async () => {
    const deepInv: PendingFoodInvestigation = {
      dishName: "طبق منزلي",
      recognitionCategory: "UNKNOWN_OR_AMBIGUOUS_FOOD",
      consumedIntent: true,
      mealType: "lunch",
      knownIngredients: [],
      askedQuestions: ["q1", "q2", "q3", "q4"],
      turnsElapsed: 4,
      expiresAt: "2026-12-28T13:15:00.000Z",
      status: "investigating",
    };

    const capped = await runNutritionOrchestrator(
      makeContext({ userMessage: "مش متأكد من الباقي", pendingInvestigation: deepInv }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async () => ({
          ok: true,
          text: JSON.stringify({
            reply: "هل كان فيه شيء آخر؟",
            card: {
              type: "food_investigation",
              data: { dishName: "طبق منزلي", knownIngredients: [], askedQuestions: ["q5"], status: "investigating" },
            },
          }),
        }),
      }
    );
    expect(capped.structuredCard).toBeNull();
    expect(capped.reply).toContain("2–3 مكونات");

    // Performance benchmark: 50 multi-ingredient deterministic calculations
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) {
      await calculateRecipeNutrition({
        dishName: "Chicken Biryani",
        ingredients: [
          { name: "أرز مطبوخ", quantityGrams: 200, state: "cooked", role: "base", isApproximate: false },
          { name: "دجاج مطبوخ", quantityGrams: 150, state: "cooked", role: "protein", isApproximate: false },
          { name: "سمنة", quantityGrams: 14, state: "unknown", role: "oil_fat", isApproximate: false },
          { name: "بصل", quantityGrams: 50, state: "cooked", role: "base", isApproximate: false },
        ],
        isApproximateRecipe: false,
      });
    }
    const avgMs = (performance.now() - t0) / 50;
    console.info(`[RECIPE_CALC_BENCH_50] avg=${avgMs.toFixed(3)}ms`);
    expect(avgMs).toBeLessThan(10);
  });
});
