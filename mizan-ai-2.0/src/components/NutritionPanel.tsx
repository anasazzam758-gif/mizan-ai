"use client";

import { useRef, useState } from "react";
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
  BarChart3,
} from "lucide-react";
import type { ActivitySummaryWidgetData } from "./ActivityFlameWidget";
import {
  getDefaultActivityGoalsForSport,
  type ActivityGoalConfig,
} from "@/lib/nutrition/sports-engine";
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
  createdAt?: string | Date;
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
  onRequireAuth?: () => void;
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
  onRequireAuth,
  busyActivityCategory,
  onCloseMobile,
}: Props) {
  const { targets, consumed, meals } = data;
  const remainingCalories = data.remaining?.calories ?? Math.max(0, targets.calories - consumed.calories);
  const overCalories = data.overTarget?.calories ?? Math.max(0, consumed.calories - targets.calories);

  const calPct = Math.min(100, Math.round((consumed.calories / Math.max(1, targets.calories)) * 100));
  const proteinPct = Math.min(100, Math.round((consumed.protein / Math.max(1, targets.protein)) * 100));
  const carbsPct = Math.min(100, Math.round((consumed.carbs / Math.max(1, targets.carbs)) * 100));
  const fatPct = Math.min(100, Math.round((consumed.fat / Math.max(1, targets.fat)) * 100));

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCalories, setEditCalories] = useState("");
  const [savedUsualIds, setSavedUsualIds] = useState<Record<string, boolean>>({});
  const savingUsualIdsRef = useRef<Set<string>>(new Set());
  const savingEditRef = useRef(false);

  async function saveMealAsUsual(m: DashboardMeal) {
    if (savingUsualIdsRef.current.has(m.id) || savedUsualIds[m.id]) return;
    savingUsualIdsRef.current.add(m.id);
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
    } finally {
      savingUsualIdsRef.current.delete(m.id);
    }
  }

  function startEdit(m: DashboardMeal) {
    setEditingId(m.id);
    setEditName(m.name);
    setEditCalories(String(Math.round(m.calories)));
  }

  async function saveEdit(id: string) {
    if (!onEditMeal || savingEditRef.current) return;
    const cleanName = editName.trim();
    const calNum = editCalories.trim() ? Number(editCalories) : NaN;
    const hasValidName = cleanName.length > 0;
    const hasValidCal = Number.isFinite(calNum) && calNum >= 0 && calNum <= 8000;
    if (!hasValidName && !hasValidCal) return;
    savingEditRef.current = true;
    try {
      await onEditMeal(id, {
        name: hasValidName ? cleanName : undefined,
        calories: hasValidCal ? calNum : undefined,
      });
      setEditingId(null);
    } finally {
      savingEditRef.current = false;
    }
  }

  // Always resolve the 4 selectable movement/activity types so the 5th pillar is NEVER missing
  const activityGoals: ActivityGoalConfig[] =
    data.activity?.goals && data.activity.goals.length > 0
      ? data.activity.goals
      : getDefaultActivityGoalsForSport(data.profileMeta?.primarySport);

  const completedWorkouts = new Set(data.activity?.completedWorkoutCategories ?? []);
  const hasActivityDone = completedWorkouts.size > 0;
  const activityPct = hasActivityDone ? 100 : 0;

  // Live, exact 5-Pillar × 20% = 100% completion logic:
  // 1) Calories  2) Protein  3) Carbs  4) Fat  5) Activity / Movement (any 1 of 4)
  const caloriesDone = consumed.calories >= Math.round(Math.max(1, targets.calories) * 0.9);
  const proteinDone = Math.round(consumed.protein) >= Math.max(1, Math.round(targets.protein));
  const carbsDone = Math.round(consumed.carbs) >= Math.max(1, Math.round(targets.carbs));
  const fatDone = Math.round(consumed.fat) >= Math.max(1, Math.round(targets.fat));

  const flameTotal = 5 as const;
  const flameCompleted = [caloriesDone, proteinDone, carbsDone, fatDone, hasActivityDone].filter(
    Boolean
  ).length;
  const flamePct = flameCompleted * 20;
  const fallbackMot = getFlameMotivation(flameCompleted, flameTotal);
  const motivationLine = isRtl ? fallbackMot.ar : fallbackMot.en;

  const flameStageClass = `mizan-flame-stage-${Math.min(4, flameCompleted)}`;
  const flameColorClass =
    flameCompleted === 0
      ? "text-zinc-900"
      : flameCompleted === 1
      ? "text-yellow-500"
      : flameCompleted === 2
      ? "text-amber-500"
      : flameCompleted === 3
      ? "text-orange-500"
      : flameCompleted === 4
      ? "text-red-500"
      : "text-red-600";

  const segmentActiveClass =
    flameCompleted <= 1
      ? "bg-yellow-400"
      : flameCompleted === 2
      ? "bg-amber-500"
      : flameCompleted === 3
      ? "bg-orange-500"
      : "bg-red-600";

  const showAuthState = data.authenticated || Boolean(isAuthenticated);
  const balanceAdvice = evaluateDailyMacroCalorieBalance({
    targets,
    consumed,
    weightKg: data.profileMeta?.weightKg ?? null,
  });

  // Concentric 5-Ring SVG geometry:
  // Outer -> Inner: 1. Calories | 2. Protein | 3. Carbs | 4. Fat | 5. Activity / Movement (+20% each)
  const ringSpecs = [
    { id: "calories", r: 74, stroke: "#1E7A4C", track: "#E5ECE7", pct: calPct },
    { id: "protein", r: 64, stroke: "#0D9488", track: "#E6F4F1", pct: proteinPct },
    { id: "carbs", r: 54, stroke: "#EA580C", track: "#FDECE3", pct: carbsPct },
    { id: "fat", r: 44, stroke: "#0F3D26", track: "#E5EBE7", pct: fatPct },
    { id: "activity", r: 34, stroke: "#C2410C", track: "#FBE9E0", pct: activityPct },
  ];

  const legendItems = [
    {
      key: "calories",
      dotClass: "bg-[#1E7A4C]",
      label: isRtl ? "السعرات" : "Calories",
      value: `${consumed.calories}/${targets.calories}`,
      done: caloriesDone,
    },
    {
      key: "protein",
      dotClass: "bg-[#0D9488]",
      label: isRtl ? "البروتين" : "Protein",
      value: `${consumed.protein}g/${targets.protein}g`,
      done: proteinDone,
    },
    {
      key: "carbs",
      dotClass: "bg-[#EA580C]",
      label: isRtl ? "الكارب" : "Carbs",
      value: `${consumed.carbs}g/${targets.carbs}g`,
      done: carbsDone,
    },
    {
      key: "fat",
      dotClass: "bg-[#0F3D26]",
      label: isRtl ? "الدهون" : "Fat",
      value: `${consumed.fat}g/${targets.fat}g`,
      done: fatDone,
    },
  ];

  function handleActivityClick(goal: ActivityGoalConfig, done: boolean) {
    if (!showAuthState) {
      onRequireAuth?.();
      return;
    }
    onToggleActivity?.(goal, done);
  }

  return (
    <aside
      aria-label={isRtl ? "لوحة التغذية اليومية" : "Live daily nutrition panel"}
      className="flex h-full flex-col bg-off-white border-s border-border-warm px-2.5 py-2.5 lg:px-4 lg:py-3.5 overflow-y-auto space-y-2.5 lg:space-y-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-border-warm gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <Flame className="h-3.5 w-3.5 lg:h-4 lg:w-4 shrink-0 text-accent-orange" aria-hidden="true" />
          <h2 className="text-[11px] lg:text-xs font-extrabold text-dark-green tracking-tight truncate">
            {isRtl ? "ملخص اليوم" : "Daily Summary"}
          </h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {showAuthState && (
            <Link
              href="/activity"
              className="inline-flex items-center gap-1 rounded-full bg-white border border-border-warm px-2 py-0.5 lg:px-2.5 lg:py-1 text-[9.5px] lg:text-[10.5px] font-bold text-primary-green hover:border-primary-green/50 transition"
            >
              <BarChart3 className="h-2.5 w-2.5 lg:h-3 lg:w-3" aria-hidden="true" />
              {isRtl ? "الشهري" : "Monthly"}
            </Link>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={isRtl ? "إغلاق لوحة التغذية" : "Close nutrition panel"}
              className="lg:hidden rounded-lg p-1 text-dark-green/80 hover:bg-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Hero Nested 5-Ring Concentric Dial + Glowing Flame Core (5 Pillars × 20% = 100%) */}
      <div className="rounded-2xl border border-border-warm bg-white p-2.5 lg:p-4 shadow-[0_2px_12px_-6px_rgba(15,61,38,0.1)] space-y-2.5 lg:space-y-3.5">
        <div className="flex flex-col items-center">
          <div className="relative flex h-[116px] w-[116px] lg:h-[158px] lg:w-[158px] items-center justify-center">
            <svg
              role="img"
              aria-label={
                isRtl
                  ? `تقدّم يومك ${flamePct}% (${flameCompleted}/5): السعرات ${calPct}%، البروتين ${proteinPct}%، الكارب ${carbsPct}%، الدهون ${fatPct}%، النشاط ${activityPct}%`
                  : `Daily progress ${flamePct}% (${flameCompleted}/5): Calories ${calPct}%, Protein ${proteinPct}%, Carbs ${carbsPct}%, Fat ${fatPct}%, Activity ${activityPct}%`
              }
              className="h-full w-full -rotate-90"
              viewBox="0 0 168 168"
            >
              {ringSpecs.map((ring) => {
                const c = 2 * Math.PI * ring.r;
                const offset = c - (ring.pct / 100) * c;
                return (
                  <g key={ring.id}>
                    <circle
                      cx="84"
                      cy="84"
                      r={ring.r}
                      stroke={ring.track}
                      strokeWidth="6.5"
                      fill="none"
                    />
                    <circle
                      cx="84"
                      cy="84"
                      r={ring.r}
                      stroke={ring.stroke}
                      strokeWidth="6.5"
                      strokeLinecap="round"
                      fill="none"
                      strokeDasharray={c}
                      strokeDashoffset={offset}
                      className="transition-all duration-500 ease-out"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Central Flame Core */}
            <div className="absolute flex flex-col items-center justify-center text-center">
              <Flame
                className={`h-4 w-4 lg:h-6 lg:w-6 ${flameStageClass} ${flameColorClass}`}
                fill="currentColor"
                aria-hidden="true"
              />
              <span dir="ltr" className="text-[11px] lg:text-xs font-extrabold text-dark-green tabular-nums leading-tight mt-0.5">
                {flamePct}%
              </span>
              <span dir="ltr" className="text-[9px] lg:text-[9.5px] font-bold text-dark-green/75 tabular-nums">
                {flameCompleted}/{flameTotal}
              </span>
            </div>
          </div>

          <p className="mt-1 text-center text-[10px] lg:text-[11px] font-extrabold text-primary-green tabular-nums">
            {overCalories > 0
              ? isRtl
                ? `تجاوز بـ ${overCalories} سعرة`
                : `${overCalories} kcal over`
              : isRtl
              ? `متبقي ${remainingCalories} سعرة`
              : `${remainingCalories} kcal left`}
          </p>
        </div>

        {/* 5-Step 20% Pillar Progress Segments */}
        <div className="grid grid-cols-5 gap-1 lg:gap-1.5" aria-hidden="true">
          {Array.from({ length: flameTotal }).map((_, idx) => (
            <div
              key={idx}
              className={`h-1 lg:h-1.5 rounded-full transition-all duration-300 ${
                idx < flameCompleted ? segmentActiveClass : "bg-border-warm/80"
              }`}
            />
          ))}
        </div>

        {/* 4 Nutrition Metric Cards (Pillars 1-4) */}
        <div className="grid grid-cols-2 gap-1.5 lg:gap-2 pt-0.5">
          {legendItems.map((item) => (
            <div
              key={item.key}
              className={`rounded-xl border px-2 py-1.5 lg:px-2.5 lg:py-2 transition ${
                item.done
                  ? "border-primary-green/35 bg-emerald-50/55"
                  : "border-border-warm bg-off-white/70"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 text-[9.5px] lg:text-[10.5px] font-bold text-dark-green/85 truncate">
                  <span className={`h-1.5 w-1.5 lg:h-2 lg:w-2 shrink-0 rounded-full ${item.dotClass}`} aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.done && (
                  <Check className="h-2.5 w-2.5 lg:h-3 lg:w-3 shrink-0 text-primary-green" aria-hidden="true" />
                )}
              </div>
              <p dir="ltr" className="mt-0.5 text-start text-[9.5px] lg:text-[10.5px] font-extrabold text-dark-green tabular-nums truncate">
                {item.value}
              </p>
            </div>
          ))}
        </div>

        {/* 5th Pillar: Activity / Movement Card + 4 Selectable Movement Types (Always Visible!) */}
        <div
          className={`rounded-xl border p-2 lg:p-2.5 space-y-1.5 lg:space-y-2 transition ${
            hasActivityDone
              ? "border-primary-green/40 bg-emerald-50/50"
              : "border-border-warm bg-off-white/75"
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 text-[9.5px] lg:text-[10.5px] font-extrabold text-dark-green min-w-0">
              <span className="h-1.5 w-1.5 lg:h-2 lg:w-2 shrink-0 rounded-full bg-[#C2410C]" aria-hidden="true" />
              <span className="truncate">
                {isRtl ? "النشاط والحركة" : "Activity / Movement"}
              </span>
            </span>
            <span
              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] lg:text-[9.5px] font-extrabold tabular-nums ${
                hasActivityDone
                  ? "bg-primary-green text-white"
                  : "bg-white border border-border-warm text-accent-orange-hover"
              }`}
            >
              {hasActivityDone
                ? isRtl
                  ? "+20% ✓"
                  : "+20% ✓"
                : isRtl
                ? "اختر 1"
                : "Pick 1"}
            </span>
          </div>

          <div className="flex flex-col gap-1 lg:gap-1.5">
            {activityGoals.map((goal) => {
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
                  onClick={() => handleActivityClick(goal, done)}
                  className={`flex w-full items-center justify-between gap-1.5 rounded-lg lg:rounded-xl border px-2 py-1.5 lg:px-2.5 lg:py-1.5 text-[10px] lg:text-[11px] text-start transition-all duration-200 cursor-pointer disabled:opacity-60 active:scale-[0.99] ${
                    done
                      ? "border-primary-green bg-white text-dark-green font-bold shadow-xs"
                      : "border-border-warm/90 bg-white/85 text-dark-green/85 hover:border-primary-green/50 hover:bg-white font-semibold"
                  }`}
                >
                  <span className="flex items-center gap-1.5 lg:gap-2 min-w-0">
                    <span
                      className={`flex h-4 w-4 lg:h-5 lg:w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                        done
                          ? "bg-primary-green text-white"
                          : "bg-off-white border border-border-warm text-dark-green/80"
                      }`}
                    >
                      {done ? (
                        <Check className="h-2.5 w-2.5 lg:h-3 lg:w-3" aria-hidden="true" />
                      ) : (
                        <Icon className="h-2.5 w-2.5 lg:h-3 lg:w-3" aria-hidden="true" />
                      )}
                    </span>
                    <span className="truncate">{label}</span>
                  </span>
                  <span dir="ltr" className="shrink-0 text-[9px] lg:text-[10px] font-bold text-dark-green/70 tabular-nums">
                    {goal.targetMinutes}{isRtl ? "د" : "m"}
                  </span>
                </button>
              );
            })}
          </div>

          {flameCompleted > 0 && (
            <p
              role="status"
              className="flex items-center gap-1 rounded-lg bg-white/90 border border-primary-green/20 px-2 py-1 text-[9.5px] lg:text-[10px] font-bold text-dark-green leading-snug"
            >
              <Sparkles className="h-3 w-3 shrink-0 text-accent-orange" aria-hidden="true" />
              <span className="line-clamp-2">{motivationLine}</span>
            </p>
          )}
        </div>

        {/* Smart Macro-vs-Calorie Balance & Burn-to-Complete Advisor */}
        {data.authenticated && balanceAdvice.status !== "in_progress" && (
          <div
            role="status"
            className={`rounded-xl border p-2 lg:p-2.5 text-[10px] lg:text-[11px] leading-snug space-y-1.5 ${
              balanceAdvice.status === "calories_closed_need_burn"
                ? "border-accent-orange/40 bg-orange-50/90 text-dark-green"
                : "border-primary-green/30 bg-emerald-50/85 text-dark-green"
            }`}
          >
            <p className="font-extrabold flex items-center gap-1">
              {balanceAdvice.status === "calories_closed_need_burn" ? (
                <Footprints className="h-3 w-3 lg:h-3.5 lg:w-3.5 shrink-0 text-accent-orange-hover" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3 w-3 lg:h-3.5 lg:w-3.5 shrink-0 text-primary-green" aria-hidden="true" />
              )}
              <span>{isRtl ? balanceAdvice.headlineAr : balanceAdvice.headlineEn}</span>
            </p>
            <p className="text-[9.5px] lg:text-[10.5px] text-dark-green/85">
              {isRtl ? balanceAdvice.messageAr : balanceAdvice.messageEn}
            </p>
            {balanceAdvice.burnOptions.length > 0 && (
              <div className="grid grid-cols-3 gap-1 pt-0.5">
                {balanceAdvice.burnOptions.map((opt) => (
                  <div
                    key={opt.type}
                    className="rounded-lg border border-accent-orange/25 bg-white px-1 py-1 text-center"
                  >
                    <p className="text-[8.5px] lg:text-[9.5px] font-bold text-dark-green/80 truncate">
                      {isRtl ? opt.labelAr : opt.labelEn}
                    </p>
                    <p dir="ltr" className="text-[10px] lg:text-[11px] font-extrabold text-accent-orange-hover tabular-nums">
                      ~{opt.minutes}{isRtl ? "د" : "m"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Meal Timeline */}
      <div className="flex-1 min-h-0 flex flex-col space-y-1.5 lg:space-y-2 pb-2">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] lg:text-[11px] font-extrabold text-dark-green/85 uppercase tracking-wide">
            {isRtl ? "وجبات اليوم" : "Today's Meals"} ({meals.length})
          </h3>
        </div>

        {!showAuthState ? (
          <p className="rounded-xl lg:rounded-2xl border border-border-warm bg-white p-2.5 lg:p-3.5 text-[10.5px] lg:text-xs text-dark-green/80 leading-relaxed">
            {isRtl
              ? "سجّل الدخول لحفظ وجباتك ونشاطك اليومي هنا."
              : "Sign in to log meals and track your 5 daily rings here."}
          </p>
        ) : !data.authenticated ? (
          <div className="space-y-1.5" aria-busy="true">
            <div className="h-10 rounded-xl bg-white border border-border-warm animate-pulse" />
            <div className="h-10 rounded-xl bg-white border border-border-warm animate-pulse" />
          </div>
        ) : meals.length === 0 ? (
          <div className="rounded-xl lg:rounded-2xl border border-dashed border-border-warm bg-white/75 p-3 lg:p-4 text-center text-[10.5px] lg:text-xs text-dark-green/75 space-y-1">
            <Utensils className="mx-auto h-3.5 w-3.5 lg:h-4 lg:w-4 text-dark-green/60" aria-hidden="true" />
            <p className="font-semibold">
              {isRtl ? "لا توجد وجبات اليوم بعد." : "No meals logged yet."}
            </p>
          </div>
        ) : (
          <div className="space-y-1.5 lg:space-y-2 overflow-y-auto pe-0.5">
            {meals.map((m) => (
              <div
                key={m.id}
                className="group rounded-xl border border-border-warm bg-white px-2 py-2 lg:px-3 lg:py-2.5 text-[10.5px] lg:text-xs shadow-[0_1px_4px_-2px_rgba(15,61,38,0.08)]"
              >
                {editingId === m.id ? (
                  <div className="space-y-1.5">
                    <input
                      aria-label={isRtl ? "اسم الوجبة" : "Meal name"}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-border-warm bg-off-white px-2 py-1 text-[11px] font-semibold text-dark-green"
                    />
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        aria-label={isRtl ? "السعرات" : "Calories"}
                        value={editCalories}
                        onChange={(e) => setEditCalories(e.target.value)}
                        className="w-16 rounded-lg border border-border-warm bg-off-white px-1.5 py-1 text-[11px] font-semibold text-dark-green"
                      />
                      <span className="text-[9.5px] text-dark-green/75">kcal</span>
                      <button
                        type="button"
                        onClick={() => saveEdit(m.id)}
                        aria-label={isRtl ? "حفظ تعديل الوجبة" : "Save meal edit"}
                        className="ms-auto rounded-lg bg-primary-green p-1 text-white cursor-pointer"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label={isRtl ? "إلغاء التعديل" : "Cancel edit"}
                        className="rounded-lg border border-border-warm p-1 text-dark-green/75 cursor-pointer"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <p className="truncate text-[10.5px] lg:text-xs font-bold text-dark-green">{m.name}</p>
                      <p dir="ltr" className="mt-0.5 text-start text-[9.5px] lg:text-[10.5px] text-dark-green/75 tabular-nums truncate">
                        {Math.round(m.calories)} kcal · P{m.protein} C{m.carbs} F{m.fat}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => saveMealAsUsual(m)}
                        className={`p-0.5 cursor-pointer transition ${
                          savedUsualIds[m.id]
                            ? "text-primary-green"
                            : "text-dark-green/60 hover:text-primary-green"
                        }`}
                        aria-label={isRtl ? `حفظ ${m.name} كأكلة معتادة` : `Save ${m.name} as usual meal`}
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
                          className="text-dark-green/65 hover:text-primary-green p-0.5 cursor-pointer"
                          aria-label={isRtl ? `تعديل ${m.name}` : `Edit ${m.name}`}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteMeal(m.id)}
                        className="text-dark-green/65 hover:text-red-700 p-0.5 cursor-pointer"
                        aria-label={isRtl ? `حذف ${m.name}` : `Delete ${m.name}`}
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
