import { describe, it, expect } from "vitest";
import { mergeSpeechResults, mergeSpeechText } from "@/lib/voice/speech-merge";
import {
  calculateGoalComparison,
  evaluateDailyMacroCalorieBalance,
} from "@/lib/nutrition/calculator";

describe("Android & Desktop Voice-to-Text Deduplication (speech-merge)", () => {
  it("eliminates Android Samsung Internet / Chrome cumulative isFinal repetition completely", () => {
    // Reproduces the exact reported mobile voice bug where Android emits growing prefixes as isFinal
    const androidStream = [
      { 0: { transcript: "السلام عليكم بدي" }, isFinal: true },
      { 0: { transcript: "بدي اعرف" }, isFinal: true },
      { 0: { transcript: "بدي اعرف منك" }, isFinal: true },
      { 0: { transcript: "بدي اعرف منك قديش" }, isFinal: true },
      { 0: { transcript: "بدي اعرف منك قديش سعرات" }, isFinal: true },
      { 0: { transcript: "بدي اعرف منك قديش سعرات المنقوشه" }, isFinal: true },
      { 0: { transcript: "بدي اعرف منك قديش سعرات المنقوشه زعتر" }, isFinal: true },
      { 0: { transcript: "بدي اضيفها عندي" }, isFinal: false },
    ];

    const res = mergeSpeechResults(androidStream);
    expect(res.finals).toBe("السلام عليكم بدي اعرف منك قديش سعرات المنقوشه زعتر");
    expect(res.combined).toBe(
      "السلام عليكم بدي اعرف منك قديش سعرات المنقوشه زعتر بدي اضيفها عندي"
    );
    // Ensure "بدي اعرف" only appears ONCE!
    expect(res.combined.match(/بدي اعرف/g)?.length).toBe(1);
  });

  it("handles full prefix re-emissions and identical duplicate emissions cleanly", () => {
    expect(mergeSpeechText("أكلت 200 غرام دجاج", "أكلت 200 غرام دجاج مشوي")).toBe(
      "أكلت 200 غرام دجاج مشوي"
    );
    expect(mergeSpeechText("I ate chicken breast", "chicken breast")).toBe(
      "I ate chicken breast"
    );
    expect(mergeSpeechText("I ate 200g chicken", "with rice and salad")).toBe(
      "I ate 200g chicken with rice and salad"
    );
  });
});

describe("Baseline Maintenance vs. Goal Comparison & Tailored Movement Plan", () => {
  it("shows natural maintenance baseline vs. safe deficit & fat-loss movement plan for weight_loss", () => {
    const comp = calculateGoalComparison({
      age: 24,
      sex: "male",
      heightCm: 178,
      weightKg: 82,
      activityLevel: "moderate",
      goal: "weight_loss",
      primarySport: "football",
      trainingIntensity: "moderate",
      exerciseFrequency: 3,
    });

    expect(comp.adjusted.dailyCalorieTarget).toBeLessThan(comp.baseline.dailyCalorieTarget);
    expect(comp.calorieDelta).toBeLessThan(-250);
    expect(comp.adjusted.dailyProteinTarget).toBeGreaterThanOrEqual(comp.baseline.dailyProteinTarget);
    expect(comp.movementPlan.dailyStepsTarget).toBeTruthy();
    expect(comp.movementPlan.weeklyCardioMinutes).toBeGreaterThanOrEqual(120);
    expect(comp.explanationAr).toContain("احتياجك الطبيعي");
  });

  it("shows clean surplus & strength-focused movement plan for muscle_gain and adapts steps to sedentary users", () => {
    const gainSedentary = calculateGoalComparison({
      age: 22,
      sex: "male",
      heightCm: 175,
      weightKg: 70,
      activityLevel: "sedentary",
      goal: "muscle_gain",
      primarySport: "bodybuilding",
    });

    expect(gainSedentary.adjusted.dailyCalorieTarget).toBeGreaterThan(
      gainSedentary.baseline.dailyCalorieTarget
    );
    expect(gainSedentary.calorieDelta).toBeGreaterThanOrEqual(250);
    expect(gainSedentary.movementPlan.weeklyStrengthSessions).toBeGreaterThanOrEqual(3);
    expect(gainSedentary.movementPlan.dailyStepsTarget).toBe("6,000–7,500");
  });
});

describe("Smart Macro-vs-Calorie Balance & Burn-to-Complete Advisor", () => {
  const targets = { calories: 2000, protein: 150, carbs: 200, fat: 65 };

  it("Case A: Protein & Carbs closed, Fat still missing, calories left -> guides filling Fat within remaining kcal", () => {
    const advice = evaluateDailyMacroCalorieBalance({
      targets,
      consumed: { calories: 1740, protein: 150, carbs: 200, fat: 38 },
      weightKg: 80,
    });

    expect(advice.status).toBe("fill_missing_within_calories");
    expect(advice.closedMacros).toEqual(["protein", "carbs"]);
    expect(advice.missingMacros.map((m) => m.key)).toEqual(["fat"]);
    expect(advice.remainingCalories).toBe(260);
    expect(advice.burnOptions).toHaveLength(0);
    expect(advice.messageAr).toContain("الدهون الصحية");
  });

  it("Case B: Calories CLOSED (2000/2000) while Protein is still missing -> calculates walk/run/workout burn options", () => {
    const advice = evaluateDailyMacroCalorieBalance({
      targets,
      consumed: { calories: 2020, protein: 110, carbs: 215, fat: 72 },
      weightKg: 80,
    });

    expect(advice.status).toBe("calories_closed_need_burn");
    expect(advice.caloriesClosed).toBe(true);
    expect(advice.missingMacros.map((m) => m.key)).toEqual(["protein"]);
    expect(advice.burnTargetKcal).toBeGreaterThanOrEqual(160);
    expect(advice.burnOptions).toHaveLength(3);
    expect(advice.burnOptions.map((o) => o.type)).toEqual([
      "brisk_walk",
      "running",
      "intense_workout",
    ]);
    for (const opt of advice.burnOptions) {
      expect(opt.minutes).toBeGreaterThanOrEqual(8);
    }
  });

  it("Case C & D: Returns balanced_all_done when all macros hit, and in_progress when early in the day", () => {
    const done = evaluateDailyMacroCalorieBalance({
      targets,
      consumed: { calories: 1990, protein: 150, carbs: 198, fat: 65 },
    });
    expect(done.status).toBe("balanced_all_done");

    const early = evaluateDailyMacroCalorieBalance({
      targets,
      consumed: { calories: 450, protein: 35, carbs: 50, fat: 12 },
    });
    expect(early.status).toBe("in_progress");
  });
});
