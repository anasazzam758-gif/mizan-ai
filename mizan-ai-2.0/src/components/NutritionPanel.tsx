"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Trash2,
  Pencil,
  Check,
  Flame,
  Utensils,
  X,
  Bookmark,
  BookmarkCheck,
  Trophy,
  Dumbbell,
  HeartPulse,
  Footprints,
  Sparkles,
} from "lucide-react";
import type { ActivitySummaryWidgetData } from "./ActivityFlameWidget";
import type { ActivityGoalConfig } from "@/lib/nutrition/sports-engine";
import { getFlameMotivation, type ActivityCategory } from "@/lib/activity/activity-engine";
import { evaluateDailyMacroCalorieBalance } from "@/lib/nutrition/calculator";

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
  date?: string;
  targets: { calories: number; protein: number; carbs: number; fat: number };
  consumed: { calories: number; protein: number; carbs: number; fat: number };
  remaining?: { calories: number; protein: number; carbs: number; fat: number };
  overTarget?: { calories: number; protein: number; carbs: number; fat: number };
  meals: DashboardMeal[];
  profileMeta?: {
    onboardingCompleted: boolean;
    primarySport: string;
    goal: string;
    timezone: string;
    weightKg?: number | null;
  } | null;
  activity?: ActivitySummaryWidgetData | null;
}

interface Props {
  data: DashboardData;
  isRtl: boolean;
  isAuthenticated?: boolean;
  onDeleteMeal: (id: string) => void;
  onEditMeal?: (id: string, patch: { name?: string; calories?: number; quantityGrams?: number }) => Promise<void>;
  onToggleActivity?: (goal: ActivityGoalConfig, currentlyCompleted: boolean) => Promise<void>;
  busyActivityCategory?: string | null;
  onCloseMobile?: () => void;
}

function getMiniWorkoutIcon(cat: ActivityCategory) {
  switch (cat) {
    case "sport_training":
      return Trophy;
    case "strength":
      return Dumbbell;
    case "cardio":
      return HeartPulse;
    case "daily_movement":
      return Footprints;
  }
}

export function NutritionPanel({
  data,
  isRtl,
  isAuthenticated,
  onDeleteMeal,
  onEditMeal,
  onToggleActivity,
  busyActivityCategory,
  onCloseMobile,
}: Props) {
  const { targets, consumed, meals } = data;
  const remainingCalories = data.remaining?.calories ?? Math.max(0, targets.calories - consumed.calories);
  const overCalories = data.overTarget?.calories ?? Math.max(0, consumed.calories - targets.calories);
  const pct = Math.min(100, Math.round((consumed.calories / Math.max(1, targets.calories)) * 100));
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCalories, setEditCalories] = useState("");
  const [savedUsualIds, setSavedUsualIds] = useState<Record<string, boolean>>({});

  async function saveMealAsUsual(m: DashboardMeal) {
    try {
      const res = await fetch("/api/usual-meals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: m.name,
          mealType: m.mealType || "lunch",
          quantityGrams: m.quantityGrams || 100,
          calories: m.calories,
          protein: m.protein,
          carbs: m.carbs,
          fat: m.fat,
          source: "estimate",
        }),
      });
      if (res.ok) {
        setSavedUsualIds((prev) => ({ ...prev, [m.id]: true }));
      }
    } catch {
      // ignore transient error
    }
  }

  function startEdit(m: DashboardMeal) {
    setEditingId(m.id);
    setEditName(m.name);
    setEditCalories(String(Math.round(m.calories)));
  }

  async function saveEdit(id: string) {
    if (!onEditMeal) return;
    const cleanName = editName.trim();
    const calNum = editCalories.trim() ? Number(editCalories) : NaN;
    const hasValidName = cleanName.length > 0;
    const hasValidCal = Number.isFinite(calNum) && calNum >= 0 && calNum <= 8000;
    if (!hasValidName && !hasValidCal) return;
    await onEditMeal(id, {
      name: hasValidName ? cleanName : undefined,
      calories: hasValidCal ? calNum : undefined,
    });
    setEditingId(null);
  }

  const macroBar = (label: string, val: number, max: number, colorClass: string) => {
    const p = Math.min(100, Math.round((val / Math.max(1, max)) * 100));
    const over = Math.max(0, Math.round((val - max) * 10) / 10);
    return (
      <div className="space-y-0.5">
        <div className="flex items-center justify-between text-[11px] font-semibold">
          <span className="text-dark-green/80">{label}</span>
          <span dir="ltr" className="tabular-nums text-dark-green">
            {val}g / {max}g
            {over > 0 && (
              <span className="ms-1 text-[10px] font-bold text-accent-orange-hover">+{over}g</span>
            )}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={label}
          aria-valuenow={val}
          aria-valuemin={0}
          aria-valuemax={max}
          className="h-1.5 w-full overflow-hidden rounded-full bg-white border border-border-warm/80"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
            style={{ width: `${p}%` }}
          />
        </div>
      </div>
    );
  };

  const flameCompleted = Math.min(4, Math.max(0, data.activity?.completedCount ?? 0));
  const flameTotal = data.activity?.totalGoals ?? 4;
  const flamePct = data.activity?.completionPct ?? Math.round((flameCompleted / Math.max(1, flameTotal)) * 100);
  const completedWorkouts = new Set(data.activity?.completedWorkoutCategories ?? []);
  const fallbackMot = getFlameMotivation(flameCompleted);
  const motivationLine = isRtl
    ? data.activity?.motivationAr || fallbackMot.ar
    : data.activity?.motivationEn || fallbackMot.en;

  const flameColorClass =
    flameCompleted === 0
      ? "text-zinc-900"
      : flameCompleted === 1
      ? "text-yellow-500"
      : flameCompleted === 2
      ? "text-orange-500"
      : "text-red-600";
  const segmentActiveClass =
    flameCompleted === 1
      ? "bg-yellow-400"
      : flameCompleted === 2
      ? "bg-orange-500"
      : flameCompleted >= 3
      ? "bg-red-600"
      : "bg-zinc-900";

  const showAuthState = data.authenticated || Boolean(isAuthenticated);
  const balanceAdvice = evaluateDailyMacroCalorieBalance({
    targets,
    consumed,
    weightKg: data.profileMeta?.weightKg ?? null,
  });

  return (
    <aside
      aria-label={isRtl ? "لوحة التغذية اليومية" : "Live daily nutrition panel"}
      className="flex h-full flex-col bg-off-white border-s border-border-warm px-3 py-2.5 overflow-y-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-border-warm">
        <div className="flex items-center gap-1.5">
          <Flame className="h-3.5 w-3.5 text-accent-orange" aria-hidden="true" />
          <h2 className="text-xs font-extrabold text-dark-green">
            {isRtl ? "ملخص اليوم" : "Daily Summary"}
          </h2>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={isRtl ? "إغلاق لوحة التغذية" : "Close nutrition panel"}
            className="lg:hidden rounded-lg p-1 text-dark-green/75 hover:bg-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Compact Calorie Row (Ring + Remaining side-by-side to save vertical space!) */}
      <div className="my-2.5 flex items-center gap-3">
        <div className="relative flex h-[72px] w-[72px] shrink-0 items-center justify-center">
          <svg
            role="img"
            aria-label={
              isRtl
                ? `استهلاك السعرات ${consumed.calories} من ${targets.calories} سعرة (${pct}%)`
                : `Calories consumed ${consumed.calories} of ${targets.calories} kcal (${pct}%)`
            }
            className="h-[72px] w-[72px] -rotate-90"
            viewBox="0 0 72 72"
          >
            <circle cx="36" cy="36" r={radius} stroke="#E5ECE7" strokeWidth="6" fill="none" />
            <circle
              cx="36"
              cy="36"
              r={radius}
              stroke="#1E7A4C"
              strokeWidth="6"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute text-center">
            <p className="text-sm font-extrabold leading-tight text-dark-green tabular-nums">
              {consumed.calories}
            </p>
            <p dir="ltr" className="text-[9px] font-semibold text-dark-green/70 tabular-nums">
              / {targets.calories}
            </p>
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-[11px] font-bold text-primary-green tabular-nums">
            {overCalories > 0
              ? isRtl
                ? `تجاوز بـ ${overCalories} سعرة`
                : `${overCalories} kcal over`
              : isRtl
              ? `متبقي ${remainingCalories} سعرة`
              : `${remainingCalories} kcal left`}
          </p>
          <p className="text-[10px] text-dark-green/75 tabular-nums">
            {isRtl ? `الهدف اليومي ${targets.calories} سعرة` : `Daily target: ${targets.calories} kcal`}
          </p>
        </div>
      </div>

      {/* Clean Macro Bars */}
      <div className="space-y-2 pb-2.5 border-b border-border-warm">
        {macroBar(isRtl ? "البروتين" : "Protein", consumed.protein, targets.protein, "bg-primary-green")}
        {macroBar(isRtl ? "الكارب" : "Carbs", consumed.carbs, targets.carbs, "bg-accent-orange")}
        {macroBar(isRtl ? "الدهون" : "Fat", consumed.fat, targets.fat, "bg-dark-green")}

        {/* Smart Macro-vs-Calorie Balance & Burn-to-Complete Advisor */}
        {data.authenticated && balanceAdvice.status !== "in_progress" && (
          <div
            role="status"
            className={`mt-2 rounded-xl border p-2.5 text-[11px] leading-snug space-y-1.5 ${
              balanceAdvice.status === "calories_closed_need_burn"
                ? "border-accent-orange/40 bg-orange-50/90 text-dark-green"
                : "border-primary-green/30 bg-emerald-50/85 text-dark-green"
            }`}
          >
            <p className="font-extrabold flex items-center gap-1">
              {balanceAdvice.status === "calories_closed_need_burn" ? (
                <Footprints className="h-3.5 w-3.5 shrink-0 text-accent-orange-hover" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary-green" aria-hidden="true" />
              )}
              <span>{isRtl ? balanceAdvice.headlineAr : balanceAdvice.headlineEn}</span>
            </p>
            <p className="text-[10.5px] text-dark-green/85">
              {isRtl ? balanceAdvice.messageAr : balanceAdvice.messageEn}
            </p>
            {balanceAdvice.burnOptions.length > 0 && (
              <div className="grid grid-cols-3 gap-1 pt-0.5">
                {balanceAdvice.burnOptions.map((opt) => (
                  <div
                    key={opt.type}
                    className="rounded-lg border border-accent-orange/25 bg-white px-1.5 py-1 text-center"
                  >
                    <p className="text-[9.5px] font-bold text-dark-green/80 truncate">
                      {isRtl ? opt.labelAr : opt.labelEn}
                    </p>
                    <p dir="ltr" className="text-[11px] font-extrabold text-accent-orange-hover tabular-nums">
                      ~{opt.minutes} {isRtl ? "د" : "min"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Daily Flame Goals + 1-Tap Mini Activity Picker (Always Accessible, Zero Clutter!) */}
      {data.authenticated && data.activity && (
        <div className="py-2.5 border-b border-border-warm">
          <div className="rounded-xl border border-border-warm bg-white p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 font-extrabold text-dark-green tabular-nums">
                <span className="relative inline-flex items-center justify-center">
                  <Flame
                    className={`h-4 w-4 mizan-flame-stage-${flameCompleted} ${flameColorClass}`}
                    fill="currentColor"
                    aria-hidden="true"
                  />
                </span>
                {isRtl ? "الشعلة اليومية" : "Daily Flame"} {flameCompleted}/{flameTotal}
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  dir="ltr"
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    flameCompleted === 0
                      ? "bg-zinc-900/10 text-zinc-800"
                      : flameCompleted === 1
                      ? "bg-yellow-100 text-yellow-900"
                      : flameCompleted === 2
                      ? "bg-orange-100 text-orange-900"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {flamePct}%
                </span>
                <Link
                  href="/activity"
                  className="text-[10px] font-bold text-primary-green hover:underline"
                >
                  {isRtl ? "الشهري" : "Monthly"}
                </Link>
              </div>
            </div>

            {/* 4-Step Progressive Color Bar */}
            <div className="grid grid-cols-4 gap-1" aria-hidden="true">
              {Array.from({ length: flameTotal }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-1.5 rounded-full transition-colors duration-200 ${
                    idx < flameCompleted ? segmentActiveClass : "bg-border-warm/80"
                  }`}
                />
              ))}
            </div>

            {/* Compact 2x2 Quick Activity Picker (1 tap -> instant 1/4 activation!) */}
            {onToggleActivity && data.activity.goals.length > 0 && (
              <div className="space-y-1.5 pt-0.5">
                <p className="text-[10px] font-semibold text-dark-green/75">
                  {isRtl ? "اختر نشاطاً واحداً لتفعيل الشعلة:" : "Tap 1 activity to ignite today's ring:"}
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {data.activity.goals.map((goal) => {
                    const done = completedWorkouts.has(goal.category);
                    const Icon = getMiniWorkoutIcon(goal.category);
                    const label = isRtl ? goal.labelAr : goal.labelEn;
                    const isBusy = busyActivityCategory === goal.category;
                    return (
                      <button
                        key={goal.category}
                        type="button"
                        disabled={isBusy}
                        aria-pressed={done}
                        onClick={() => onToggleActivity(goal, done)}
                        className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] text-start transition cursor-pointer disabled:opacity-60 ${
                          done
                            ? "border-primary-green bg-primary-green/10 text-dark-green font-bold"
                            : "border-border-warm bg-off-white/80 text-dark-green/85 hover:border-primary-green/50 hover:bg-white font-medium"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                            done
                              ? "bg-primary-green text-white"
                              : "bg-white border border-border-warm text-dark-green/75"
                          }`}
                        >
                          {done ? (
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : (
                            <Icon className="h-2.5 w-2.5" aria-hidden="true" />
                          )}
                        </span>
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Instant Status / Encouragement Line */}
            {flameCompleted > 0 && (
              <p
                role="status"
                className="flex items-center gap-1 rounded-lg bg-emerald-50/80 border border-primary-green/20 px-2 py-1 text-[10px] font-bold text-dark-green leading-snug"
              >
                <Sparkles className="h-3 w-3 shrink-0 text-accent-orange" aria-hidden="true" />
                <span className="truncate">{motivationLine}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Live Meal Timeline */}
      <div className="mt-2.5 flex-1 min-h-0 flex flex-col space-y-1.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-extrabold text-dark-green/80 uppercase tracking-wide">
            {isRtl ? "وجبات اليوم" : "Today's Meals"} ({meals.length})
          </h3>
        </div>

        {!showAuthState ? (
          <p className="rounded-xl border border-border-warm bg-white p-2.5 text-[11px] text-dark-green/80 leading-relaxed">
            {isRtl
              ? "سجّل الدخول لحفظ وجباتك ومشاهدة تقدمك اليومي هنا."
              : "Sign in to log meals and track your daily progress here."}
          </p>
        ) : !data.authenticated ? (
          <div className="rounded-xl border border-border-warm bg-white/70 p-2.5 text-[11px] text-dark-green/70 animate-pulse">
            {isRtl ? "جاري تحميل بيانات يومك..." : "Loading today's summary..."}
          </div>
        ) : meals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-warm bg-white/60 p-2.5 text-center text-[11px] text-dark-green/70">
            <Utensils className="mx-auto mb-1 h-3.5 w-3.5 text-dark-green/55" aria-hidden="true" />
            {isRtl ? "لا توجد وجبات مسجّلة اليوم." : "No meals logged yet."}
          </div>
        ) : (
          <div className="space-y-1.5 overflow-y-auto pe-0.5">
            {meals.map((m) => (
              <div
                key={m.id}
                className="group rounded-xl border border-border-warm bg-white px-2.5 py-2 text-xs"
              >
                {editingId === m.id ? (
                  <div className="space-y-1.5">
                    <input
                      aria-label={isRtl ? "اسم الوجبة" : "Meal name"}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-border-warm bg-off-white px-2 py-1 text-xs font-semibold text-dark-green"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        aria-label={isRtl ? "السعرات" : "Calories"}
                        value={editCalories}
                        onChange={(e) => setEditCalories(e.target.value)}
                        className="w-20 rounded-lg border border-border-warm bg-off-white px-2 py-1 text-xs font-semibold text-dark-green"
                      />
                      <span className="text-[10px] text-dark-green/75">kcal</span>
                      <button
                        type="button"
                        onClick={() => saveEdit(m.id)}
                        aria-label={isRtl ? "حفظ تعديل الوجبة" : "Save meal edit"}
                        className="ms-auto rounded-lg bg-primary-green p-1 text-white cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label={isRtl ? "إلغاء التعديل" : "Cancel edit"}
                        className="rounded-lg border border-border-warm p-1 text-dark-green/75 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-bold text-dark-green">{m.name}</p>
                      <p dir="ltr" className="mt-0.5 text-start text-[10px] text-dark-green/70 tabular-nums">
                        {Math.round(m.calories)} kcal · P {m.protein}g · C {m.carbs}g · F {m.fat}g
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => saveMealAsUsual(m)}
                        className={`p-0.5 cursor-pointer transition ${
                          savedUsualIds[m.id]
                            ? "text-primary-green"
                            : "text-dark-green/55 hover:text-primary-green"
                        }`}
                        aria-label={isRtl ? `حفظ ${m.name} كأكلة معتادة` : `Save ${m.name} as usual meal`}
                        title={
                          savedUsualIds[m.id]
                            ? isRtl ? "محفوظة كأكلتك المعتادة" : "Saved as usual"
                            : isRtl ? "حفظ كأكلتي المعتادة" : "Save as usual meal"
                        }
                      >
                        {savedUsualIds[m.id] ? (
                          <BookmarkCheck className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Bookmark className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                      {onEditMeal && (
                        <button
                          type="button"
                          onClick={() => startEdit(m)}
                          className="text-dark-green/60 hover:text-primary-green p-0.5 cursor-pointer"
                          aria-label={isRtl ? `تعديل ${m.name}` : `Edit ${m.name}`}
                          title={isRtl ? "تعديل الوجبة" : "Edit meal"}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteMeal(m.id)}
                        className="text-dark-green/60 hover:text-red-700 p-0.5 cursor-pointer"
                        aria-label={isRtl ? `حذف ${m.name}` : `Delete ${m.name}`}
                        title={isRtl ? "حذف الوجبة" : "Delete meal"}
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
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
