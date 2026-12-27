"use client";

import { useState } from "react";
import { Trash2, Pencil, Check, Flame, Utensils, X } from "lucide-react";

export interface DashboardMeal {
  id: string;
  name: string;
  mealType: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  quantityGrams: number;
}

export interface DashboardData {
  authenticated: boolean;
  targets: { calories: number; protein: number; carbs: number; fat: number };
  consumed: { calories: number; protein: number; carbs: number; fat: number };
  meals: DashboardMeal[];
}

interface Props {
  data: DashboardData;
  isRtl: boolean;
  onDeleteMeal: (id: string) => void;
  onEditMeal?: (id: string, patch: { name?: string; calories?: number; quantityGrams?: number }) => Promise<void>;
  onCloseMobile?: () => void;
}

export function NutritionPanel({ data, isRtl, onDeleteMeal, onEditMeal, onCloseMobile }: Props) {
  const { targets, consumed, meals } = data;
  const remaining = Math.max(0, targets.calories - consumed.calories);
  const pct = Math.min(100, Math.round((consumed.calories / Math.max(1, targets.calories)) * 100));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCalories, setEditCalories] = useState("");

  function startEdit(m: DashboardMeal) {
    setEditingId(m.id);
    setEditName(m.name);
    setEditCalories(String(Math.round(m.calories)));
  }

  async function saveEdit(id: string) {
    if (!onEditMeal) return;
    const calNum = Number(editCalories);
    await onEditMeal(id, {
      name: editName.trim() || undefined,
      calories: Number.isFinite(calNum) && calNum >= 0 ? calNum : undefined,
    });
    setEditingId(null);
  }

  const macroBar = (label: string, val: number, max: number, colorClass: string) => {
    const p = Math.min(100, Math.round((val / Math.max(1, max)) * 100));
    return (
      <div className="space-y-1">
        <div className="flex justify-between text-xs font-semibold">
          <span className="text-dark-green/85">{label}</span>
          <span className="tabular-nums text-dark-green">
            {val}g / {max}g
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={label}
          aria-valuenow={val}
          aria-valuemin={0}
          aria-valuemax={max}
          className="h-2 w-full overflow-hidden rounded-full bg-white border border-border-warm"
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ${colorClass}`}
            style={{ width: `${p}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label={isRtl ? "لوحة التغذية اليومية" : "Live daily nutrition panel"}
      className="flex h-full flex-col bg-off-white border-s border-border-warm p-4 overflow-y-auto"
    >
      <div className="flex items-center justify-between pb-3 border-b border-border-warm">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-accent-orange" aria-hidden="true" />
          <h2 className="text-sm font-extrabold text-dark-green">
            {isRtl ? "ملخص اليوم الحي" : "Live Daily Nutrition"}
          </h2>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={isRtl ? "إغلاق لوحة التغذية" : "Close nutrition panel"}
            className="lg:hidden rounded-lg p-1.5 text-dark-green/75 hover:bg-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Animated Calorie Progress Ring */}
      <div className="my-5 flex flex-col items-center">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <svg
            role="img"
            aria-label={
              isRtl
                ? `استهلاك السعرات ${consumed.calories} من ${targets.calories} سعرة (${pct}%)`
                : `Calories consumed ${consumed.calories} of ${targets.calories} kcal (${pct}%)`
            }
            className="h-28 w-28 -rotate-90"
            viewBox="0 0 104 104"
          >
            <circle cx="52" cy="52" r={radius} stroke="#E5ECE7" strokeWidth="9" fill="none" />
            <circle
              cx="52"
              cy="52"
              r={radius}
              stroke="#1E7A4C"
              strokeWidth="9"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700"
            />
          </svg>
          <div className="absolute text-center">
            <p className="text-xl font-extrabold text-dark-green tabular-nums">{consumed.calories}</p>
            <p dir="ltr" className="text-[11px] font-semibold text-dark-green/75 tabular-nums">
              / {targets.calories} kcal
            </p>
          </div>
        </div>
        <p className="mt-2 text-xs font-bold text-primary-green tabular-nums">
          {isRtl ? `متبقي ${remaining} سعرة اليوم` : `${remaining} kcal remaining`}
        </p>
      </div>

      {/* Macro Bars */}
      <div className="space-y-3 pb-5 border-b border-border-warm">
        {macroBar(isRtl ? "البروتين" : "Protein", consumed.protein, targets.protein, "bg-primary-green")}
        {macroBar(isRtl ? "الكربوهيدرات" : "Carbs", consumed.carbs, targets.carbs, "bg-accent-orange")}
        {macroBar(isRtl ? "الدهون" : "Fat", consumed.fat, targets.fat, "bg-dark-green")}
      </div>

      {/* Live Meal Timeline */}
      <div className="mt-4 flex-1 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-dark-green/80 uppercase tracking-wide">
            {isRtl ? "وجبات اليوم" : "Today's Timeline"} ({meals.length})
          </h3>
        </div>

        {!data.authenticated ? (
          <p className="rounded-xl border border-border-warm bg-white p-3 text-xs text-dark-green/80 leading-relaxed">
            {isRtl
              ? "سجّل الدخول لحفظ وجباتك ومشاهدة تقدمك اليومي تلقائياً هنا."
              : "Sign in to log meals and see your live daily progress here."}
          </p>
        ) : meals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-warm bg-white/60 p-4 text-center text-xs text-dark-green/75">
            <Utensils className="mx-auto mb-1.5 h-4 w-4 text-dark-green/60" aria-hidden="true" />
            {isRtl ? "لم تسجّل أي وجبة اليوم بعد." : "No meals logged yet today."}
          </div>
        ) : (
          <div className="space-y-2">
            {meals.map((m) => (
              <div
                key={m.id}
                className="group rounded-xl border border-border-warm bg-white p-2.5 text-xs"
              >
                {editingId === m.id ? (
                  <div className="space-y-2">
                    <input
                      aria-label={isRtl ? "اسم الوجبة" : "Meal name"}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-border-warm bg-off-white px-2 py-1 text-xs font-semibold text-dark-green"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        aria-label={isRtl ? "السعرات" : "Calories"}
                        value={editCalories}
                        onChange={(e) => setEditCalories(e.target.value)}
                        className="w-24 rounded-lg border border-border-warm bg-off-white px-2 py-1 text-xs font-semibold text-dark-green"
                      />
                      <span className="text-[11px] text-dark-green/75">kcal</span>
                      <button
                        type="button"
                        onClick={() => saveEdit(m.id)}
                        aria-label={isRtl ? "حفظ تعديل الوجبة" : "Save meal edit"}
                        className="ms-auto rounded-lg bg-primary-green p-1.5 text-white cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label={isRtl ? "إلغاء التعديل" : "Cancel edit"}
                        className="rounded-lg border border-border-warm p-1.5 text-dark-green/75 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-dark-green">{m.name}</p>
                      <p className="mt-0.5 text-[11px] text-dark-green/75 tabular-nums">
                        {Math.round(m.calories)} kcal · P {m.protein}g · C {m.carbs}g · F {m.fat}g
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onEditMeal && (
                        <button
                          type="button"
                          onClick={() => startEdit(m)}
                          className="text-dark-green/65 hover:text-primary-green p-1 cursor-pointer"
                          aria-label={isRtl ? `تعديل ${m.name}` : `Edit ${m.name}`}
                          title={isRtl ? "تعديل الوجبة" : "Edit meal"}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteMeal(m.id)}
                        className="text-dark-green/65 hover:text-red-700 p-1 cursor-pointer"
                        aria-label={isRtl ? `حذف ${m.name}` : `Delete ${m.name}`}
                        title={isRtl ? "حذف الوجبة" : "Delete meal"}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
