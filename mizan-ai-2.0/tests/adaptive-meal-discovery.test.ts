import { describe, it, expect, vi } from "vitest";
import {
  getAdaptiveFoodGuidance,
  normalizeIngredientGrams,
  calculateRecipeNutrition,
} from "@/lib/nutrition/ingredient-engine";
import {
  runNutritionOrchestrator,
  isImmediateCalculateRequest,
  isMealCompleteConfirmation,
  isUserUncertainAnswer,
  type OrchestratorContext,
  type PendingFoodInvestigation,
} from "@/lib/ai/orchestrator";

function makeCtx(overrides: Partial<OrchestratorContext> = {}): OrchestratorContext {
  return {
    userMessage: "",
    locale: "ar",
    history: [],
    profile: {
      age: 26,
      sex: "male",
      heightCm: 177,
      weightKg: 76,
      goal: "maintain",
      activityLevel: "moderate",
      dailyCalorieTarget: 2400,
      dailyProteinTarget: 150,
      dailyCarbsTarget: 270,
      dailyFatTarget: 75,
      onboardingCompleted: true,
    },
    todayTotals: { calories: 400, protein: 30, carbs: 40, fat: 12, mealCount: 1 },
    nowMs: Date.parse("2026-12-28T15:00:00.000Z"),
    requestId: "req-adaptive-meal",
    ...overrides,
  };
}

const emptySearch = async (q: string) => ({
  query: q,
  confidence: "none" as const,
  matches: [],
  isSuggestion: false,
});

describe("Adaptive Food Graph, Density Conversions & Global / Beverage Intelligence", () => {
  it("Scenario 1–4: retrieves food-specific adaptive guidance for Zaatar, Maamoul, Shawarma, Eggs, Kefta, Pizza, Pasta, and Beverages", () => {
    const zaatar = getAdaptiveFoodGuidance("أكلت زعتر");
    expect(zaatar?.id).toBe("zaatar");
    expect(zaatar?.clarifyDimensions.some((d) => d.includes("manoushe"))).toBe(true);

    const maamoul = getAdaptiveFoodGuidance("أكلت معمول");
    expect(maamoul?.id).toBe("maamoul");
    expect(maamoul?.clarifyDimensions.some((d) => d.includes("pistachio"))).toBe(true);

    const shawarma = getAdaptiveFoodGuidance("أكلت شاورما");
    expect(shawarma?.id).toBe("shawarma");
    expect(shawarma?.likelyPairings.some((p) => p.includes("garlic"))).toBe(true);

    const eggs = getAdaptiveFoodGuidance("أكلت بيض");
    expect(eggs?.id).toBe("eggs");

    const kefta = getAdaptiveFoodGuidance("أكلت كفتة");
    expect(kefta?.id).toBe("kefta");
    expect(kefta?.likelyPairings).toContain("Arabic bread");

    const cola = getAdaptiveFoodGuidance("شربت كولا");
    expect(cola?.id).toBe("soft_drink");
    expect(cola?.dietRegularCheck).toBe(true);

    const pizza = getAdaptiveFoodGuidance("I ate pizza");
    expect(pizza?.id).toBe("pizza");
  });

  it("Scenario 11: converts food-specific household measurements by density (1 tbsp zaatar != 1 tbsp olive oil != 1 tbsp salad)", () => {
    const tbspOil = normalizeIngredientGrams({
      name: "olive oil",
      unit: "tbsp",
      unitCount: 1,
      state: "unknown",
      role: "oil_fat",
      isApproximate: false,
    });
    const tbspZaatar = normalizeIngredientGrams({
      name: "خلطة زعتر",
      unit: "ملعقة كبيرة",
      unitCount: 1,
      state: "dry",
      role: "base",
      isApproximate: false,
    });
    const tbspVeg = normalizeIngredientGrams({
      name: "chopped salad",
      unit: "tablespoon",
      unitCount: 1,
      state: "raw",
      role: "side",
      isApproximate: false,
    });
    const handfulNuts = normalizeIngredientGrams({
      name: "almonds",
      unit: "handful",
      unitCount: 1,
      state: "raw",
      role: "topping",
      isApproximate: false,
    });
    const canCola = normalizeIngredientGrams({
      name: "كولا عادية",
      unit: "علبة",
      unitCount: 1,
      state: "unknown",
      role: "beverage",
      isApproximate: false,
    });

    expect(tbspOil.grams).toBe(14);
    expect(tbspZaatar.grams).toBe(6);
    expect(tbspVeg.grams).toBe(10);
    expect(tbspOil.grams).not.toBe(tbspZaatar.grams);
    expect(handfulNuts.grams).toBe(28);
    expect(canCola.grams).toBe(330);
  });

  it("distinguishes Regular Cola vs Diet/Zero Cola, Whole vs Skim Milk, and Maamoul Date vs Pistachio", async () => {
    const regCola = await calculateRecipeNutrition({
      dishName: "Regular Cola",
      ingredients: [{ name: "كولا عادية", unit: "علبة", unitCount: 1, state: "unknown", role: "beverage", isApproximate: false }],
      isApproximateRecipe: false,
      unknownFactors: [],
    });
    const dietCola = await calculateRecipeNutrition({
      dishName: "Diet Cola",
      ingredients: [{ name: "كولا زيرو", unit: "علبة", unitCount: 1, state: "unknown", role: "beverage", isApproximate: false }],
      isApproximateRecipe: false,
      unknownFactors: [],
    });
    expect(regCola.totals?.calories).toBe(139); // 42 * 3.3 = 139 kcal
    expect(dietCola.totals?.calories).toBe(0);

    const dateMaamoul = await calculateRecipeNutrition({
      dishName: "معمول تمر",
      ingredients: [{ name: "معمول بالتمر", quantityGrams: 45, state: "baked", role: "dessert", isApproximate: false }],
      isApproximateRecipe: false,
      unknownFactors: [],
    });
    const pistachioMaamoul = await calculateRecipeNutrition({
      dishName: "معمول فستق",
      ingredients: [{ name: "معمول بالفستق", quantityGrams: 45, state: "baked", role: "dessert", isApproximate: false }],
      isApproximateRecipe: false,
      unknownFactors: [],
    });
    expect(pistachioMaamoul.totals!.calories).toBeGreaterThan(dateMaamoul.totals!.calories);
  });

  it("Scenario 12: aggregates a COMPLETE multi-item meal (Main + Bread + Side + Sauce + Beverage + Dessert) with uncertainty range", async () => {
    const fullMeal = await calculateRecipeNutrition({
      dishName: "وجبة كفتة كاملة مع إضافات ومشروب وحلو",
      ingredients: [
        { name: "لحم بقري مطبوخ", quantityGrams: 180, state: "grilled", role: "protein", isApproximate: false },
        { name: "خبز عربي", unit: "رغيف", unitCount: 1, state: "baked", role: "base", isApproximate: true },
        { name: "حمص بالطحينة", unit: "ملعقة كبيرة", unitCount: 2, state: "unknown", role: "side", isApproximate: true },
        { name: "ثومية", unit: "ملعقة كبيرة", unitCount: 1, state: "unknown", role: "sauce", isApproximate: true },
        { name: "كولا عادية", unit: "علبة", unitCount: 1, state: "unknown", role: "beverage", isApproximate: false },
        { name: "كنافة", quantityGrams: 100, state: "baked", role: "dessert", isApproximate: true },
      ],
      isApproximateRecipe: true,
      unknownFactors: ["exact oil in kefta"],
    });

    expect(fullMeal.confidence).toBe("ESTIMATED");
    expect(fullMeal.breakdown).toHaveLength(6);
    expect(fullMeal.totals!.calories).toBeGreaterThan(1000);
    expect(fullMeal.estimatedRange).not.toBeNull();
    expect(fullMeal.estimatedRange!.caloriesLow).toBeLessThan(fullMeal.totals!.calories);
    expect(fullMeal.estimatedRange!.caloriesHigh).toBeGreaterThan(fullMeal.totals!.calories);
    expect(fullMeal.estimatedRange!.unknownFactors).toContain("exact oil in kefta");
  });
});

describe("Smart Stopping, Uncertainty ('ما بعرف'), Immediate Calc ('خلص احسبلي'), & Photo Identification", () => {
  it("detects immediate calculate, meal completeness, and uncertainty expressions in AR & EN", () => {
    expect(isImmediateCalculateRequest("خلص احسبلي")).toBe(true);
    expect(isImmediateCalculateRequest("just calculate now")).toBe(true);
    expect(isMealCompleteConfirmation("هذا كل شي")).toBe(true);
    expect(isMealCompleteConfirmation("بس هيك")).toBe(true);
    expect(isMealCompleteConfirmation("that's all")).toBe(true);
    expect(isUserUncertainAnswer("ما بعرف")).toBe(true);
    expect(isUserUncertainAnswer("مش متأكد")).toBe(true);
    expect(isUserUncertainAnswer("I don't know")).toBe(true);
  });

  it("Scenario 9: immediately stops questioning and computes deterministically on 'خلص احسبلي' with ZERO extra Gemini calls", async () => {
    const callGeminiFn = vi.fn();
    const activeInv: PendingFoodInvestigation = {
      dishName: "منقوشة زعتر متوسطة بزيت كثير",
      recognitionCategory: "KNOWN_FOOD_NOT_IN_DATABASE",
      consumedIntent: true,
      mealType: "breakfast",
      knownIngredients: [
        { name: "منقوشة زعتر", quantityGrams: 150, state: "baked", role: "base", isApproximate: true },
        { name: "زيت زيتون", unit: "ملعقة كبيرة", unitCount: 1, state: "unknown", role: "oil_fat", isApproximate: true },
      ],
      askedQuestions: ["form", "size", "oil_level"],
      unknownFactors: [],
      turnsElapsed: 3,
      expiresAt: "2026-12-28T15:15:00.000Z",
      status: "investigating",
    };

    const out = await runNutritionOrchestrator(
      makeCtx({ userMessage: "خلص احسبلي", pendingInvestigation: activeInv }),
      { searchFoodsWithResolutionFn: emptySearch, callGeminiFn }
    );

    expect(callGeminiFn).not.toHaveBeenCalled();
    expect(out.structuredCard?.type).toBe("meal_confirmation");
    // 150g manoushe (443 kcal) + 14g extra olive oil (124 kcal) = 567 kcal
    expect(out.structuredCard?.data?.calories).toBe(567);
    expect(out.structuredCard?.data?.estimatedRange).toBeTruthy();
  });

  it("Scenario 7: handles 'ما بعرف' gracefully by recording unknownFactor so AI never repeats the question", async () => {
    const activeInv: PendingFoodInvestigation = {
      dishName: "شاورما دجاج",
      recognitionCategory: "KNOWN_FOOD_NOT_IN_DATABASE",
      consumedIntent: true,
      mealType: "lunch",
      knownIngredients: [
        { name: "دجاج مطبوخ", quantityGrams: 120, state: "cooked", role: "protein", isApproximate: true },
      ],
      askedQuestions: ["meat_type", "fries_inside"],
      unknownFactors: [],
      turnsElapsed: 2,
      expiresAt: "2026-12-28T15:15:00.000Z",
      status: "investigating",
    };

    let capturedPrompt = "";
    const out = await runNutritionOrchestrator(
      makeCtx({ userMessage: "ما بعرف", pendingInvestigation: activeInv }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async (params) => {
          capturedPrompt = params.systemInstruction;
          return {
            ok: true,
            text: JSON.stringify({
              reply: "ولا يهمك! رح أترك البطاطا غير مؤكدة. كانت السندويشة صغيرة ولا متوسطة ولا كبيرة؟",
              card: {
                type: "food_investigation",
                data: {
                  dishName: "شاورما دجاج",
                  knownIngredients: activeInv.knownIngredients,
                  askedQuestions: ["meat_type", "fries_inside", "size"],
                  unknownFactors: ["fries_inside"],
                  status: "investigating",
                },
              },
            }),
          };
        },
      }
    );

    expect(capturedPrompt).toContain('"fries_inside"');
    expect(out.structuredCard?.type).toBe("food_investigation");
    expect(out.structuredCard?.data?.unknownFactors).toContain("fries_inside");
  });

  it("Scenario 5: supports multimodal meal photo identification paired with adaptive clarification", async () => {
    let sawImageAttachment = false;
    let sawHasFoodPhotoRule = false;
    const dummyJpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]).toString("base64");

    const out = await runNutritionOrchestrator(
      makeCtx({
        userMessage: "حلّل صورة هذه الوجبة",
        imageAttachment: { mimeType: "image/jpeg", base64Data: dummyJpegB64 },
      }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async (params) => {
          sawImageAttachment = Boolean(params.imageAttachment?.base64Data);
          sawHasFoodPhotoRule = params.systemInstruction.includes("hasFoodPhoto=true");
          return {
            ok: true,
            text: JSON.stringify({
              reply: "شايف إن الطبق غالباً فيه رز ودجاج. حتى أتأكد من الحساب، الدجاج مشوي أو مقلي؟",
              card: {
                type: "food_investigation",
                data: {
                  dishName: "طبق رز ودجاج (من الصورة)",
                  knownIngredients: [],
                  askedQuestions: ["chicken_cooking_method"],
                  status: "investigating",
                },
              },
            }),
          };
        },
      }
    );

    expect(sawImageAttachment).toBe(true);
    expect(sawHasFoodPhotoRule).toBe(true);
    expect(out.structuredCard?.type).toBe("food_investigation");
    expect(out.reply).toContain("مشوي أو مقلي");
  });

  it("Scenario 10: handles unknown global/regional dishes (Japanese Ramen / Palestinian Maftoul) via adaptive discovery", async () => {
    let capturedPrompt = "";
    const out = await runNutritionOrchestrator(
      makeCtx({ userMessage: "أكلت مفتول فلسطيني" }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async (params) => {
          capturedPrompt = params.systemInstruction;
          return {
            ok: true,
            text: JSON.stringify({
              reply: "صحتين! المفتول كان مع دجاج أو لحم؟ وكم تقريباً حجم الصحن؟",
              card: {
                type: "food_investigation",
                data: {
                  dishName: "مفتول فلسطيني",
                  knownIngredients: [],
                  askedQuestions: ["protein_type", "portion_size"],
                  status: "investigating",
                },
              },
            }),
          };
        },
      }
    );

    expect(capturedPrompt).toContain("regional_rice_stew");
    expect(out.structuredCard?.type).toBe("food_investigation");
  });

  it("Security: POST /api/chat rejects forged image magic bytes and unsupported SVG MIME types with 400", async () => {
    const { POST } = await import("@/app/api/chat/route");
    const fakePngB64 = Buffer.from("<script>alert(1)</script>".repeat(5)).toString("base64");

    const reqForged = new Request("http://localhost:3000/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Host: "localhost:3000",
      },
      body: JSON.stringify({
        message: "حلّل الصورة",
        locale: "ar",
        image: { mimeType: "image/png", base64Data: fakePngB64 },
      }),
    });
    const resForged = await POST(reqForged);
    expect(resForged.status).toBe(400);

    const reqSvg = new Request("http://localhost:3000/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        Host: "localhost:3000",
      },
      body: JSON.stringify({
        message: "حلّل الصورة",
        locale: "ar",
        image: { mimeType: "image/svg+xml", base64Data: fakePngB64 },
      }),
    });
    const resSvg = await POST(reqSvg);
    expect(resSvg.status).toBe(400);
  });

  it("Multi-Meal Single Message: calculates 4 meals item-by-item deterministically on server and computes Grand Total", async () => {
    let capturedPrompt = "";
    const out = await runNutritionOrchestrator(
      makeCtx({
        userMessage:
          "اليوم أكلت الفطور منقوشة زعتر، الغداء 200غ صدر دجاج مشوي مع 150غ رز، العشاء بيضتين مسلوقين، والسناك تفاحة",
      }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async (params) => {
          capturedPrompt = params.systemInstruction;
          return {
            ok: true,
            text: JSON.stringify({
              reply: "حسبتلك كل وجبات يومك واحدة تلو الأخرى مع المجموع الكلي!",
              card: {
                type: "multi_meal_confirmation",
                data: {
                  title: "ملخص وجبات يومك (4 وجبات)",
                  meals: [
                    {
                      name: "منقوشة زعتر",
                      mealType: "breakfast",
                      quantityGrams: 150,
                      calories: 99999, // untrusted LLM number must be stripped & replaced!
                      protein: 999,
                      carbs: 999,
                      fat: 999,
                      ingredients: [{ name: "منقوشة زعتر", quantityGrams: 150, state: "baked", role: "base", isApproximate: true }],
                    },
                    {
                      name: "دجاج مشوي مع رز",
                      mealType: "lunch",
                      quantityGrams: 350,
                      calories: 99999,
                      protein: 0,
                      carbs: 0,
                      fat: 0,
                      ingredients: [
                        { name: "صدر دجاج مشوي", quantityGrams: 200, state: "grilled", role: "protein", isApproximate: false },
                        { name: "رز مطبوخ", quantityGrams: 150, state: "cooked", role: "base", isApproximate: false },
                      ],
                    },
                    {
                      name: "بيضتين مسلوقين",
                      mealType: "dinner",
                      quantityGrams: 100,
                      calories: 0,
                      protein: 0,
                      carbs: 0,
                      fat: 0,
                      ingredients: [{ name: "بيض مسلوق", quantityGrams: 100, state: "boiled", role: "protein", isApproximate: false }],
                    },
                    {
                      name: "تفاحة متوسطة",
                      mealType: "snack",
                      quantityGrams: 150,
                      calories: 0,
                      protein: 0,
                      carbs: 0,
                      fat: 0,
                      ingredients: [{ name: "تفاح", quantityGrams: 150, state: "raw", role: "dessert", isApproximate: true }],
                    },
                  ],
                },
              },
            }),
          };
        },
      }
    );

    expect(capturedPrompt).toContain("MULTI-MEAL / WHOLE-DAY BREAKDOWN RULE");
    expect(capturedPrompt).toContain("SMART NUTRITION DISCUSSION & DEBATE RULE");
    expect(out.structuredCard?.type).toBe("multi_meal_confirmation");
    const mealsOut = out.structuredCard?.data?.meals as Array<{ calories: number; protein: number }>;
    const grandTotal = out.structuredCard?.data?.grandTotal as { calories: number; protein: number; mealCount: number };
    expect(mealsOut.length).toBe(4);
    expect(grandTotal.mealCount).toBe(4);
    // Verify server stripped 99999 and summed all 4 meals accurately!
    const expectedSumCal = mealsOut.reduce((s, m) => s + m.calories, 0);
    expect(grandTotal.calories).toBe(expectedSumCal);
    expect(grandTotal.calories).toBeGreaterThan(950);
    expect(grandTotal.calories).toBeLessThan(1500);
    expect(grandTotal.protein).toBeGreaterThan(75);
  });

  it("Regression: meal_confirmation card is NEVER dropped when Gemini sends null for servings/totalRecipeWeightGrams/consumedWeightGrams", async () => {
    const out = await runNutritionOrchestrator(
      makeCtx({ userMessage: "منقوشة زعتر 175 غرام" }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async () => ({
          ok: true,
          text: JSON.stringify({
            reply: "صحتين! هذه السعرات التقريبية لمنقوشة الزعتر (175 غرام) جاهزة للتأكيد والتسجيل:",
            card: {
              type: "meal_confirmation",
              data: {
                name: "منقوشة زعتر",
                mealType: null,
                quantityGrams: "175g",
                calories: 500,
                protein: 14,
                carbs: 65,
                fat: 20,
                source: "estimate",
                matchedFoodId: null,
                servings: null,
                totalRecipeWeightGrams: null,
                consumedWeightGrams: null,
                isApproximateRecipe: true,
                ingredients: [
                  {
                    name: "منقوشة زعتر",
                    quantityGrams: 175,
                    unit: null,
                    unitCount: null,
                    state: "toasted_flatbread", // unexpected enum value must safely fallback to "unknown"
                    role: "main_dish", // unexpected role must safely fallback to "base"
                    isApproximate: true,
                  },
                ],
              },
            },
          }),
        }),
      }
    );

    expect(out.structuredCard).not.toBeNull();
    expect(out.structuredCard?.type).toBe("meal_confirmation");
    expect(Number(out.structuredCard?.data?.calories)).toBeGreaterThan(400);
    expect(Number(out.structuredCard?.data?.quantityGrams)).toBe(175);
  });

  it("Regression: decomposed manoushe (عجينة منقوشة + زعتر + زيت زيتون) resolves dough macros accurately instead of 0g protein / 0g carbs", async () => {
    const out = await runNutritionOrchestrator(
      makeCtx({ userMessage: "منقوشة زعتر 175 غرام" }),
      {
        searchFoodsWithResolutionFn: emptySearch,
        callGeminiFn: async () => ({
          ok: true,
          text: JSON.stringify({
            reply: "صحتين! حسبت لك منقوشة الزعتر (175 غرام):",
            card: {
              type: "meal_confirmation",
              data: {
                name: "منقوشة زعتر",
                mealType: "breakfast",
                quantityGrams: 175,
                calories: 500,
                protein: 12,
                carbs: 65,
                fat: 20,
                source: "estimate",
                isApproximateRecipe: true,
                ingredients: [
                  { name: "عجينة منقوشة", quantityGrams: 120, state: "baked", role: "base", isApproximate: true },
                  { name: "خلطة زعتر", quantityGrams: 20, state: "dry", role: "other", isApproximate: true },
                  { name: "زيت زيتون", quantityGrams: 15, state: "unknown", role: "oil_fat", isApproximate: true },
                ],
              },
            },
          }),
        }),
      }
    );

    expect(out.structuredCard?.type).toBe("meal_confirmation");
    expect(Number(out.structuredCard?.data?.protein)).toBeGreaterThan(10);
    expect(Number(out.structuredCard?.data?.carbs)).toBeGreaterThan(55);
    expect(Number(out.structuredCard?.data?.fat)).toBeGreaterThan(15);
    expect(Number(out.structuredCard?.data?.calories)).toBeGreaterThan(450);
  });
});
