"use client";

import Link from "next/link";
import {
  Flame,
  Check,
  Trophy,
  Dumbbell,
  Footprints,
  HeartPulse,
  Sparkles,
  Beef,
  Wheat,
  Droplets,
} from "lucide-react";
import type { ActivityGoalConfig } from "@/lib/nutrition/sports-engine";
import {
  getFlameMotivation,
  type ActivityCategory,
  type FlameRingItem,
} from "@/lib/activity/activity-engine";

export interface ActivitySummaryWidgetData {
  date: string;
  completedCount: number;
  totalGoals: number;
  completionPct: number;
  allGoalsCompleted: boolean;
  currentStreak: number;
  longestStreak: number;
  completedCategories: string[];
  completedWorkoutCategories?: string[];
  rings?: FlameRingItem[];
  motivationEn?: string;
  motivationAr?: string;
  goals: ActivityGoalConfig[];
}

interface Props {
  activity: ActivitySummaryWidgetData;
  isRtl: boolean;
  compact?: boolean;
  busyCategory?: string | null;
  onToggleCategory?: (goal: ActivityGoalConfig, currentlyCompleted: boolean) => void;
}

function getWorkoutIcon(category: ActivityCategory) {
  switch (category) {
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

function getRingIcon(id: FlameRingItem["id"]) {
  switch (id) {
    case "calories":
      return Flame;
    case "workout":
      return Trophy;
    case "protein":
      return Beef;
    case "carbs":
      return Wheat;
    case "fat":
      return Droplets;
  }
}

export function ActivityFlameWidget({
  activity,
  isRtl,
  compact = false,
  busyCategory = null,
  onToggleCategory,
}: Props) {
  const stage = Math.min(4, Math.max(0, activity.completedCount));
  const completedWorkouts = new Set(activity.completedWorkoutCategories ?? []);

  const fallbackMotivation = getFlameMotivation(stage);
  const motivationText = isRtl
    ? activity.motivationAr || fallbackMotivation.ar
    : activity.motivationEn || fallbackMotivation.en;

  const rings: FlameRingItem[] =
    activity.rings && activity.rings.length === 4
      ? activity.rings
      : [
          {
            id: "workout",
            labelEn: "Daily Activity",
            labelAr: "النشاط البدني",
            completed: completedWorkouts.size > 0,
            progressTextEn: completedWorkouts.size > 0 ? `${completedWorkouts.size} done ✓` : "Pick 1 of 4",
            progressTextAr: completedWorkouts.size > 0 ? `تم ${completedWorkouts.size} ✓` : "اختر 1 من 4",
            pct: completedWorkouts.size > 0 ? 100 : 0,
          },
          {
            id: "protein",
            labelEn: "Protein Goal",
            labelAr: "هدف البروتين",
            completed: activity.completedCategories.includes("protein"),
            progressTextEn: "Auto from meals",
            progressTextAr: "تلقائي من الوجبات",
            pct: activity.completedCategories.includes("protein") ? 100 : 0,
          },
          {
            id: "carbs",
            labelEn: "Carbs Goal",
            labelAr: "هدف الكارب",
            completed: activity.completedCategories.includes("carbs"),
            progressTextEn: "Auto from meals",
            progressTextAr: "تلقائي من الوجبات",
            pct: activity.completedCategories.includes("carbs") ? 100 : 0,
          },
          {
            id: "fat",
            labelEn: "Fat Goal",
            labelAr: "هدف الدهون",
            completed: activity.completedCategories.includes("fat"),
            progressTextEn: "Auto from meals",
            progressTextAr: "تلقائي من الوجبات",
            pct: activity.completedCategories.includes("fat") ? 100 : 0,
          },
        ];

  // Progressive Daily Flame Achievement colors:
  // 0/4 (0%) = Black/Dark (resets every new day!) -> 1/4 = Yellow -> 2/4 = Orange -> 3/4 = Red -> 4/4 = Blazing Crimson-Gold + X Flare
  const flameFill =
    stage === 0
      ? "text-zinc-900"
      : stage === 1
      ? "text-yellow-500"
      : stage === 2
      ? "text-orange-500"
      : stage === 3
      ? "text-red-600"
      : "text-red-600";

  const flameBg =
    stage === 0
      ? "bg-zinc-900/10 border-zinc-400/60"
      : stage === 1
      ? "bg-yellow-50 border-yellow-300"
      : stage === 2
      ? "bg-orange-50 border-orange-300"
      : stage === 3
      ? "bg-red-50 border-red-400 shadow-sm"
      : "bg-gradient-to-br from-yellow-200 via-orange-200 to-red-200 border-red-500 shadow-md";

  const leftRings = rings.slice(0, 2);
  const rightRings = rings.slice(2, 4);

  const renderRingTile = (ring: FlameRingItem) => {
    const Icon = getRingIcon(ring.id);
    const label = isRtl ? ring.labelAr : ring.labelEn;
    const progressText = isRtl ? ring.progressTextAr : ring.progressTextEn;

    return (
      <div
        key={ring.id}
        className={`flex flex-col items-center gap-1 rounded-2xl border text-center transition-all duration-200 ${
          ring.completed
            ? "border-primary-green bg-primary-green/10 text-dark-green shadow-xs"
            : "border-border-warm bg-white text-dark-green/85"
        } ${compact ? "w-full py-2 px-1.5" : "w-full p-3"}`}
      >
        <span
          className={`flex items-center justify-center rounded-full border transition-all duration-200 ${
            compact ? "h-8 w-8" : "h-10 w-10"
          } ${
            ring.completed
              ? "border-primary-green bg-primary-green text-white scale-105"
              : "border-border-warm bg-off-white text-dark-green/75"
          }`}
        >
          {ring.completed ? (
            <Check className={compact ? "h-4 w-4" : "h-5 w-5"} aria-hidden="true" />
          ) : (
            <Icon className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} aria-hidden="true" />
          )}
        </span>
        <span
          className={`font-bold leading-tight line-clamp-2 ${
            compact ? "text-[10px]" : "text-xs"
          }`}
        >
          {label}
        </span>
        <span className="text-[10px] font-semibold text-dark-green/80 tabular-nums">
          {progressText}
        </span>
      </div>
    );
  };

  return (
    <section
      aria-label={isRtl ? "تقدم النشاط والماكروز واللهب اليومي" : "Daily flame progress: activity and macros"}
      className={`rounded-2xl border border-border-warm bg-white ${
        compact ? "p-3" : "p-5 sm:p-6"
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5">
          <Flame className="h-4 w-4 text-accent-orange" aria-hidden="true" />
          <h3 className={`font-extrabold text-dark-green ${compact ? "text-xs" : "text-base"}`}>
            {isRtl ? "أهداف اليوم واللهب" : "Daily Flame Goals"}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-full border border-accent-orange/30 bg-accent-orange/10 px-2 py-0.5 text-[11px] font-extrabold text-accent-orange-hover tabular-nums"
            title={isRtl ? "السلسلة الحالية" : "Current streak"}
          >
            <Flame className="h-3 w-3" aria-hidden="true" />
            {activity.currentStreak} {isRtl ? "يوم" : "d"}
          </span>
          {compact && (
            <Link
              href="/activity"
              className="text-[11px] font-bold text-primary-green hover:underline"
            >
              {isRtl ? "التفاصيل" : "Full view"}
            </Link>
          )}
        </div>
      </div>

      {/* Central Flame Surrounded by 4 Goals: 1 Activity + Protein + Carbs + Fat */}
      <div className="grid grid-cols-3 items-center gap-2 sm:gap-3">
        <div className="space-y-2">{leftRings.map(renderRingTile)}</div>

        <div className="flex flex-col items-center justify-center text-center py-1">
          <div className="relative flex items-center justify-center">
            {stage === 4 && (
              <>
                <span
                  aria-hidden="true"
                  className="mizan-flame-celebrate-ring absolute inset-0 rounded-full border-2 border-red-500/70"
                />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 64 64"
                  className="mizan-flame-x-flare pointer-events-none absolute -inset-3 h-[calc(100%+24px)] w-[calc(100%+24px)] text-amber-400"
                >
                  <path
                    d="M14 14 L50 50 M50 14 L14 50"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    opacity="0.85"
                  />
                  <path
                    d="M32 4 L32 16 M32 48 L32 60 M4 32 L16 32 M48 32 L60 32"
                    stroke="#EF4444"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    opacity="0.75"
                  />
                </svg>
              </>
            )}
            <div
              className={`relative flex items-center justify-center rounded-full border-2 transition-all duration-300 ${
                compact ? "h-16 w-16" : "h-24 w-24"
              } ${flameBg}`}
            >
              <Flame
                aria-hidden="true"
                className={`mizan-flame-stage-${stage} ${flameFill} ${
                  compact ? "h-8 w-8" : "h-12 w-12"
                }`}
                fill="currentColor"
              />
            </div>
          </div>

          <p className={`mt-2 font-extrabold text-dark-green tabular-nums ${compact ? "text-xs" : "text-sm"}`}>
            {stage} / {activity.totalGoals}
          </p>
          <p className="text-[10px] font-bold text-dark-green/80 tabular-nums">
            {activity.completionPct}%
          </p>
          {!compact && (
            <p className="mt-0.5 text-[10px] text-dark-green/80">
              {isRtl ? "تعود سوداء كل يوم جديد" : "Resets dark daily"}
            </p>
          )}
        </div>

        <div className="space-y-2">{rightRings.map(renderRingTile)}</div>
      </div>

      {/* Motivational Status Banner (AR / EN according to active locale) */}
      <div
        role="status"
        className={`mt-3 rounded-xl px-3 py-2 text-center font-bold leading-snug ${
          compact ? "text-[11px]" : "text-xs"
        } ${
          stage === 4
            ? "border border-primary-green/35 bg-primary-green/10 text-dark-green"
            : stage >= 1
            ? "border border-accent-orange/30 bg-orange-50/70 text-dark-green"
            : "bg-off-white text-dark-green/80"
        }`}
      >
        {stage >= 1 && (
          <Sparkles className="inline-block me-1.5 h-3.5 w-3.5 text-accent-orange" aria-hidden="true" />
        )}
        {motivationText}
      </div>

      {/* Quick 1-of-4 Physical Activity Picker */}
      {onToggleCategory && activity.goals.length > 0 && (
        <div className="mt-3 pt-3 border-t border-border-warm space-y-2">
          <p className="text-[11px] font-bold text-dark-green/80">
            {isRtl
              ? "اختر أي نشاط واحد اليوم لتفعيل دائرة النشاط (1/4):"
              : "Pick any 1 activity today to complete the Activity ring (1/4):"}
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {activity.goals.map((goal) => {
              const done = completedWorkouts.has(goal.category);
              const Icon = getWorkoutIcon(goal.category);
              const label = isRtl ? goal.labelAr : goal.labelEn;
              const isBusy = busyCategory === goal.category;

              return (
                <button
                  key={goal.category}
                  type="button"
                  disabled={isBusy}
                  aria-pressed={done}
                  aria-label={
                    done
                      ? isRtl
                        ? `إلغاء إكمال ${label}`
                        : `Undo ${label}`
                      : isRtl
                      ? `تسجيل إكمال ${label}`
                      : `Mark ${label} completed`
                  }
                  onClick={() => onToggleCategory(goal, done)}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-start transition cursor-pointer disabled:opacity-60 ${
                    done
                      ? "border-primary-green bg-primary-green/10 text-dark-green font-bold"
                      : "border-border-warm bg-off-white text-dark-green/85 hover:border-primary-green/50 hover:bg-white font-semibold"
                  } ${compact ? "text-[10px]" : "text-xs"}`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                      done
                        ? "bg-primary-green text-white"
                        : "bg-white border border-border-warm text-dark-green/75"
                    }`}
                  >
                    {done ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Icon className="h-3 w-3" aria-hidden="true" />
                    )}
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
