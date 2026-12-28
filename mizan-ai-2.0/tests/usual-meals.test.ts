import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  findMatchingUsualMeal,
  USUAL_MEALS_DDL,
  type UsualMealRecord,
} from "@/lib/nutrition/usual-meals";
import { runNutritionOrchestrator } from "@/lib/ai/orchestrator";

const SAMPLE_USUAL: UsualMealRecord = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "11111111-1111-4111-8111-111111111111",
  name: "رز ودجاج مشوي",
  normalizedName: "رز ودجاج مشوي",
  mealType: "lunch",
  quantityGrams: 380,
  calories: 580,
  protein: 52,
  carbs: 58,
  fat: 14,
  fiber: 2.5,
  source: "estimate",
  matchedFoodId: null,
  ingredientsSummary: "صدر دجاج مشوي (200g)، رز مطبوخ (165g)، زيت زيتون (15g)",
  useCount: 4,
  lastUsedAt: "2026-12-27T12:00:00Z",
  createdAt: "2026-12-20T12:00:00Z",
};

describe("Per-User Usual Meals — Recall, Zero-AI Fast Path, Isolation & Cascade", () => {
  it("matches a user's saved usual meal in Arabic and skips recall when user specifies modifications", () => {
    // Should match direct mention
    const match1 = findMatchingUsualMeal("أكلت رز ودجاج", [SAMPLE_USUAL]);
    expect(match1?.id).toBe(SAMPLE_USUAL.id);

    // Should NOT hijack when user explicitly says they modified it ("بدون زيت" or "هالمرة نقصت")
    expect(findMatchingUsualMeal("أكلت رز ودجاج بس بدون زيت", [SAMPLE_USUAL])).toBeNull();
    expect(findMatchingUsualMeal("عدّلت على رز ودجاج هالمرة", [SAMPLE_USUAL])).toBeNull();

    // Should NOT hijack when user specifies a brand-new gram weight
    expect(findMatchingUsualMeal("أكلت 450 غرام رز ودجاج", [SAMPLE_USUAL])).toBeNull();
  });

  it("orchestrator recalls user's usual meal with ZERO Gemini calls and ZERO food-catalog scans", async () => {
    let geminiCalled = false;
    let foodSearchCalled = false;

    const out = await runNutritionOrchestrator(
      {
        userMessage: "أكلت رز ودجاج",
        locale: "ar",
        history: [],
        profile: null,
        todayTotals: { calories: 0, protein: 0, carbs: 0, fat: 0, mealCount: 0 },
        usualMeals: [SAMPLE_USUAL],
        requestId: "test-usual-recall-1",
      },
      {
        callGeminiFn: async () => {
          geminiCalled = true;
          return { ok: true, text: JSON.stringify({ reply: "should not call", card: null }) };
        },
        searchFoodsWithResolutionFn: async () => {
          foodSearchCalled = true;
          return { query: "", matches: [], confidence: "none", isSuggestion: false };
        },
      }
    );

    expect(geminiCalled).toBe(false);
    expect(foodSearchCalled).toBe(false);
    expect(out.structuredCard?.type).toBe("usual_meal_recall");
    expect(out.structuredCard?.data?.calories).toBe(580);
    expect(out.reply).toContain("زي ما عم تاكلها بالعادي");
  });

  it("enforces per-user uniqueness and ON DELETE CASCADE in isolated PostgreSQL 16 (PGlite)", async () => {
    const pg = new PGlite();
    await pg.exec(`
      CREATE TABLE mizan_users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL UNIQUE
      );
      ${USUAL_MEALS_DDL}
    `);

    const uA = (await pg.query<{ id: string }>(`INSERT INTO mizan_users (email) VALUES ('a@mizan.app') RETURNING id`)).rows[0].id;
    const uB = (await pg.query<{ id: string }>(`INSERT INTO mizan_users (email) VALUES ('b@mizan.app') RETURNING id`)).rows[0].id;

    // Both User A and User B can save their own DIFFERENT version of "رز ودجاج" without collision!
    await pg.query(
      `INSERT INTO mizan_user_usual_meals (user_id, name, normalized_name, calories) VALUES ($1, 'رز ودجاج', 'رز ودجاج', 580)`,
      [uA]
    );
    await pg.query(
      `INSERT INTO mizan_user_usual_meals (user_id, name, normalized_name, calories) VALUES ($1, 'رز ودجاج', 'رز ودجاج', 820)`,
      [uB]
    );

    const aRow = await pg.query<{ calories: number }>(`SELECT calories FROM mizan_user_usual_meals WHERE user_id = $1`, [uA]);
    const bRow = await pg.query<{ calories: number }>(`SELECT calories FROM mizan_user_usual_meals WHERE user_id = $1`, [uB]);
    expect(aRow.rows[0].calories).toBe(580);
    expect(bRow.rows[0].calories).toBe(820);

    // Deleting User A deletes ONLY User A's usual meals (User B untouched!)
    await pg.query(`DELETE FROM mizan_users WHERE id = $1`, [uA]);
    const aAfter = await pg.query<{ c: number }>(`SELECT count(*)::int AS c FROM mizan_user_usual_meals WHERE user_id = $1`, [uA]);
    const bAfter = await pg.query<{ c: number }>(`SELECT count(*)::int AS c FROM mizan_user_usual_meals WHERE user_id = $1`, [uB]);
    expect(aAfter.rows[0].c).toBe(0);
    expect(bAfter.rows[0].c).toBe(1);
    await pg.close();
  });

  it("API route enforces 401 for unauthenticated users and 403 CSRF for cross-origin POST", async () => {
    const route = await import("@/app/api/usual-meals/route");
    const unauthGet = await route.GET();
    expect(unauthGet.status).toBe(401);

    const badOrigin = await route.POST(
      new Request("http://localhost:3000/api/usual-meals", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example",
          Host: "localhost:3000",
        },
        body: JSON.stringify({ name: "رز ودجاج", calories: 580, protein: 50, carbs: 60, fat: 14 }),
      })
    );
    expect(badOrigin.status).toBe(403);
  });
});
