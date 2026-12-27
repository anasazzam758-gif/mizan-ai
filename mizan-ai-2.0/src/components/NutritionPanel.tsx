"use client";

import { Trash2, Flame, Utensils, X } from "lucide-react";

export interface DashboardData {
  authenticated: boolean;
  targets: { calories: number; protein: number; carbs: number; fat: number };
  consumed: { calories: number; protein: number; carbs: number; fat: number };
  meals: {
    id: string;
    name: string;
    mealType: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    quantityGrams: number;
  }[];
}

interface Props {
  data: DashboardData;
  isRtl: boolean;
  onDeleteMeal: (id: string) => void;
  onCloseMobile?: () => void;
}

export function NutritionPanel({ data, isRtl, onDeleteMeal, onCloseMobile }: Props) {
  const { targets, consumed, meals } = data;
  const remaining = Math.max(0, targets.calories - consumed.calories);
  const pct = Math.min(100, Math.round((consumed.calories / Math.max(1, targets.calories)) * 100));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  const macroBar = (label: string, val: number, max: number, colorClass: string) => {
    const p = Math.min(100, Math.round((val / Math.max(1, max)) * 100));
    return (
      <div className="space-y-1">
        <div className="flex justify-between text-xs font-semibold">
          <span className="text-dark-green/80">{label}</span>
          <span className="tabular-nums text-dark-green">
            {val}g / {max}g
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white border border-border-warm">
          <div
            className={`h-full rounded-full transition-all duration-500 ${colorClass}`}
            style={{ width: `${p}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <aside className="flex h-full flex-col bg-off-white border-s border-border-warm p-4 overflow-y-auto">
      <div className="flex items-center justify-between pb-3 border-b border-border-warm">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-accent-orange" />
          <h2 className="text-sm font-extrabold text-dark-green">
            {isRtl ? "ملخص اليوم الحي" : "Live Daily Nutrition"}
          </h2>
        </div>
        {onCloseMobile && (
          <button onClick={onCloseMobile} className="lg:hidden p-1 text-dark-green/60">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Animated Calorie Progress Ring */}
      <div className="my-5 flex flex-col items-center">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <svg className="h-28 w-28 -rotate-90" viewBox="0 0 104 104">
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
            <p className="text-[10px] font-semibold text-dark-green/60">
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
          <h3 className="text-xs font-extrabold text-dark-green/70 uppercase tracking-wide">
            {isRtl ? "وجبات اليوم" : "Today's Timeline"} ({meals.length})
          </h3>
        </div>

        {!data.authenticated ? (
          <p className="rounded-xl border border-border-warm bg-white p-3 text-xs text-dark-green/70 leading-relaxed">
            {isRtl
              ? "سجّل الدخول لحفظ وجباتك ومشاهدة تقدمك اليومي تلقائياً هنا."
              : "Sign in to log meals and see your live daily progress here."}
          </p>
        ) : meals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-warm bg-white/60 p-4 text-center text-xs text-dark-green/60">
            <Utensils className="mx-auto mb-1.5 h-4 w-4 text-dark-green/40" />
            {isRtl ? "لم تسجّل أي وجبة اليوم بعد." : "No meals logged yet today."}
          </div>
        ) : (
          <div className="space-y-2">
            {meals.map((m) => (
              <div
                key={m.id}
                className="group flex items-start justify-between gap-2 rounded-xl border border-border-warm bg-white p-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-dark-green">{m.name}</p>
                  <p className="mt-0.5 text-[11px] text-dark-green/60 tabular-nums">
                    {Math.round(m.calories)} kcal · P {m.protein}g · C {m.carbs}g · F {m.fat}g
                  </p>
                </div>
                <button
                  onClick={() => onDeleteMeal(m.id)}
                  className="text-dark-green/40 hover:text-red-600 p-1 cursor-pointer"
                  title={isRtl ? "حذف الوجبة" : "Delete meal"}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
