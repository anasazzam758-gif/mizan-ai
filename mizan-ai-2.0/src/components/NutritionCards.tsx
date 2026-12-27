"use client";

import { useState } from "react";
import { CheckCircle2, Flame, Activity, AlertTriangle, Database, Utensils } from "lucide-react";

export interface StructuredCardData {
  type: "meal_confirmation" | "food_info" | "activity_estimate" | "daily_summary" | "none";
  data?: Record<string, unknown>;
}

interface Props {
  card: StructuredCardData;
  messageId: string;
  isRtl: boolean;
  isAuthenticated: boolean;
  onMealLogged: () => void;
  onRequireAuth: () => void;
}

export function NutritionCard({
  card,
  messageId,
  isRtl,
  isAuthenticated,
  onMealLogged,
  onRequireAuth,
}: Props) {
  const [logging, setLogging] = useState(false);
  const [logged, setLogged] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [mealType, setMealType] = useState<string>(String(card.data?.mealType || "lunch"));
  const [grams, setGrams] = useState<number>(Number(card.data?.quantityGrams || 100));

  if (!card || card.type === "none" || !card.data) return null;

  const baseGrams = Math.max(1, Number(card.data.quantityGrams || 100));
  const scale = grams / baseGrams;

  if (card.type === "meal_confirmation") {
    const calories = Math.round(Number(card.data.calories || 0) * scale);
    const protein = Math.round(Number(card.data.protein || 0) * scale * 10) / 10;
    const carbs = Math.round(Number(card.data.carbs || 0) * scale * 10) / 10;
    const fat = Math.round(Number(card.data.fat || 0) * scale * 10) / 10;
    const name = String(card.data.name || (isRtl ? "وجبة" : "Meal"));
    const isVerified = card.data.source === "verified_db";
    const matchedFoodId = card.data.matchedFoodId ? String(card.data.matchedFoodId) : null;

    async function handleConfirm() {
      if (!isAuthenticated) {
        onRequireAuth();
        return;
      }
      setLogging(true);
      setLogError(null);
      try {
        const res = await fetch("/api/meals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            mealType,
            quantityGrams: grams,
            calories,
            protein,
            carbs,
            fat,
            source: isVerified ? "verified_db" : "estimate",
            matchedFoodId,
            idempotencyKey: `msg_${messageId}`,
            loggedDate: new Date().toISOString().slice(0, 10),
          }),
        });
        if (res.ok) {
          setLogged(true);
          onMealLogged();
        } else {
          const data = await res.json().catch(() => ({}));
          setLogError(data.error || (isRtl ? "تعذر حفظ الوجبة، حاول مرة أخرى." : "Failed to save meal. Please retry."));
        }
      } catch {
        setLogError(isRtl ? "تعذر الاتصال بالخادم لحفظ الوجبة." : "Network error while saving meal.");
      } finally {
        setLogging(false);
      }
    }

    if (cancelled) {
      return (
        <div className="mt-3 rounded-2xl border border-border-warm bg-off-white px-4 py-2.5 text-xs text-dark-green/75">
          {isRtl ? "تم إلغاء تسجيل الوجبة." : "Meal logging cancelled."}
        </div>
      );
    }

    return (
      <div className="mt-3 rounded-2xl border border-primary-green/25 bg-off-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Utensils className="h-4 w-4 text-primary-green" aria-hidden="true" />
            <span className="font-bold text-sm text-dark-green">{name}</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-primary-green border border-border-warm">
            <Database className="h-3 w-3" aria-hidden="true" />
            {isVerified
              ? isRtl ? "موثّق من القاعدة" : "Verified DB"
              : isRtl ? "تقدير غذائي" : "Estimate"}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-white p-2 border border-border-warm">
            <p className="text-[11px] text-dark-green/75">{isRtl ? "سعرات" : "Kcal"}</p>
            <p className="font-extrabold text-sm text-dark-green tabular-nums">{calories}</p>
          </div>
          <div className="rounded-xl bg-white p-2 border border-border-warm">
            <p className="text-[11px] text-dark-green/75">{isRtl ? "بروتين" : "Protein"}</p>
            <p className="font-extrabold text-sm text-primary-green tabular-nums">{protein}g</p>
          </div>
          <div className="rounded-xl bg-white p-2 border border-border-warm">
            <p className="text-[11px] text-dark-green/75">{isRtl ? "كارب" : "Carbs"}</p>
            <p className="font-extrabold text-sm text-accent-orange tabular-nums">{carbs}g</p>
          </div>
          <div className="rounded-xl bg-white p-2 border border-border-warm">
            <p className="text-[11px] text-dark-green/75">{isRtl ? "دهون" : "Fat"}</p>
            <p className="font-extrabold text-sm text-dark-green tabular-nums">{fat}g</p>
          </div>
        </div>

        {logError && (
          <p role="alert" className="text-xs font-semibold text-red-700">
            {logError}
          </p>
        )}

        {!logged ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2 text-xs">
              <input
                type="number"
                min={10}
                max={3000}
                aria-label={isRtl ? "الكمية بالغرام" : "Quantity in grams"}
                value={grams}
                onChange={(e) => setGrams(Math.max(10, Number(e.target.value) || 100))}
                className="w-20 rounded-lg border border-border-warm bg-white px-2 py-1 text-xs font-bold text-dark-green"
              />
              <span className="text-dark-green/75">{isRtl ? "غرام" : "g"}</span>
              <select
                aria-label={isRtl ? "نوع الوجبة" : "Meal type"}
                value={mealType}
                onChange={(e) => setMealType(e.target.value)}
                className="rounded-lg border border-border-warm bg-white px-2 py-1 text-xs font-semibold text-dark-green"
              >
                <option value="breakfast">{isRtl ? "فطور" : "Breakfast"}</option>
                <option value="lunch">{isRtl ? "غداء" : "Lunch"}</option>
                <option value="dinner">{isRtl ? "عشاء" : "Dinner"}</option>
                <option value="snack">{isRtl ? "سناك" : "Snack"}</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCancelled(true)}
                className="rounded-xl border border-border-warm bg-white px-3 py-1.5 text-xs font-semibold text-dark-green/80 hover:bg-off-white cursor-pointer"
              >
                {isRtl ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={logging}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent-orange px-4 py-1.5 text-xs font-bold text-white hover:bg-accent-orange-hover disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {logging
                  ? isRtl ? "جارٍ الحفظ..." : "Saving..."
                  : isRtl ? "تأكيد التسجيل" : "Confirm Log"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs font-bold text-primary-green pt-1">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {isRtl ? "تم تسجيل الوجبة وتحديث يومك بنجاح!" : "Meal logged and daily totals updated!"}
          </div>
        )}
      </div>
    );
  }

  if (card.type === "food_info") {
    return (
      <div className="mt-3 rounded-2xl border border-border-warm bg-off-white p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-sm text-dark-green">
            {String(card.data.name || "")} ({Number(card.data.quantityGrams || 100)}g)
          </span>
          <span className="text-xs font-extrabold text-accent-orange tabular-nums">
            {Math.round(Number(card.data.calories || 0))} kcal
          </span>
        </div>
        <div className="flex gap-4 text-xs font-semibold text-dark-green/85">
          <span>{isRtl ? "بروتين:" : "Protein:"} {Number(card.data.protein || 0)}g</span>
          <span>{isRtl ? "كارب:" : "Carbs:"} {Number(card.data.carbs || 0)}g</span>
          <span>{isRtl ? "دهون:" : "Fat:"} {Number(card.data.fat || 0)}g</span>
        </div>
      </div>
    );
  }

  if (card.type === "activity_estimate") {
    const low = Number(card.data.estimatedCaloriesLow || 0);
    const high = Number(card.data.estimatedCaloriesHigh || 0);
    const mins = Number(card.data.durationMinutes || 30);
    return (
      <div className="mt-3 rounded-2xl border border-primary-green/20 bg-off-white p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-bold text-sm text-dark-green">
            <Activity className="h-4 w-4 text-primary-green" aria-hidden="true" />
            {String(card.data.activity || "Activity")} ({mins} {isRtl ? "دقيقة" : "min"})
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-accent-orange/10 px-3 py-0.5 text-xs font-extrabold text-accent-orange-hover tabular-nums">
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            {low}–{high} kcal
          </span>
        </div>
        <p className="flex items-start gap-1.5 text-xs leading-relaxed text-dark-green/80">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-accent-orange mt-0.5" aria-hidden="true" />
          {isRtl ? String(card.data.safetyNoteAr || "") : String(card.data.safetyNoteEn || "")}
        </p>
      </div>
    );
  }

  if (card.type === "daily_summary") {
    const cals = Number(card.data.calories || 0);
    const target = Number(card.data.targetCalories || 2000);
    const pct = Math.min(100, Math.round((cals / Math.max(1, target)) * 100));
    return (
      <div className="mt-3 rounded-2xl border border-border-warm bg-off-white p-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-bold">
          <span>{isRtl ? "ملخص اليوم الفعلي" : "Verified Daily Summary"}</span>
          <span className="text-primary-green tabular-nums">{cals} / {target} kcal ({pct}%)</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white">
          <div className="h-full rounded-full bg-primary-green" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex justify-between text-xs text-dark-green/80">
          <span>{isRtl ? "الوجبات:" : "Meals:"} {Number(card.data.mealCount || 0)}</span>
          <span>P: {Number(card.data.protein || 0)}g</span>
          <span>C: {Number(card.data.carbs || 0)}g</span>
          <span>F: {Number(card.data.fat || 0)}g</span>
        </div>
      </div>
    );
  }

  return null;
}
