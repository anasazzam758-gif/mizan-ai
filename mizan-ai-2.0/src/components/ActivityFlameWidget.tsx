"use client";

import Link from "next/link";
import { Flame, Check, Trophy, Dumbbell, Footprints, HeartPulse, Sparkles } from "lucide-react";
import type { ActivityGoalConfig } from "@/lib/nutrition/sports-engine";
import type { ActivityCategory } from "@/lib/activity/activity-engine";

export interface ActivitySummaryWidgetData {
  date: string;
  completedCount: number;
  totalGoals: number;
  completionPct: number;
  allGoalsCompleted: boolean;
  currentStreak: number;
  longestStreak: number;
  completedCategories: string[];
  goals: ActivityGoalConfig[];
}

interface Props {
  activity: ActivitySummaryWidgetData;
  isRtl: boolean;
  compact?: boolean;
  busyCategory?: string | null;
  onToggleCategory?: (goal: ActivityGoalConfig, currentlyCompleted: boolean) => void;
}

function getCategoryIcon(category: ActivityCategory) {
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

export function ActivityFlameWidget({
  activity,
  isRtl,
  compact = false,
  busyCategory = null,
  onToggleCategory,
}: Props) {
  const stage = Math.min(4, Math.max(0, activity.completedCount));
  const completedSet = new Set(activity.completedCategories);

  const stageLabel = isRtl
    ? [
        "ابدأ أول نشاط لإشعال اللهب",
        "البداية ممتازة! اللهب بدأ بالتوهّج",
        "نصف الطريق! اللهب يزداد سطوعاً",
        "اقتربت جداً! نشاط واحد ويكتمل يومك",
        "يوم نشاط مكتمل 4/4! أبدعت",
      ][stage]
    : [
        "Complete your first goal to spark the flame",
        "Great start! Your flame is glowing",
        "Halfway there! Flame is getting brighter",
        "Almost there! One more goal for a full day",
        "Full activity day complete (4/4)!",
      ][stage];

  const flameFill =
    stage === 0
      ? "text-dark-green/30"
      : stage === 1
      ? "text-amber-500"
      : stage === 2
      ? "text-accent-orange-vivid"
      : stage === 3
      ? "text-accent-orange"
      : "text-accent-orange";

  const flameBg =
    stage === 0
      ? "bg-off-white border-border-warm"
      : stage === 1
      ? "bg-amber-50 border-amber-200"
      : stage === 2
      ? "bg-orange-50 border-orange-200"
      : stage === 3
      ? "bg-orange-100/80 border-orange-300"
      : "bg-gradient-to-br from-orange-100 via-amber-50 to-emerald-50 border-accent-orange/50 shadow-sm";

  const leftGoals = activity.goals.slice(0, 2);
  const rightGoals = activity.goals.slice(2, 4);

  const renderCircleButton = (goal: ActivityGoalConfig) => {
    const done = completedSet.has(goal.category);
    const Icon = getCategoryIcon(goal.category);
    const label = isRtl ? goal.labelAr : goal.labelEn;
    const isBusy = busyCategory === goal.category;

    return (
      <button
        key={goal.category}
        type="button"
        disabled={isBusy || !onToggleCategory}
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
        onClick={() => onToggleCategory?.(goal, done)}
        className={`group flex flex-col items-center gap-1 rounded-2xl border p-2 text-center transition-all duration-200 cursor-pointer disabled:opacity-60 ${
          done
            ? "border-primary-green bg-primary-green/10 text-dark-green shadow-xs"
            : "border-border-warm bg-white text-dark-green/80 hover:border-primary-green/50 hover:bg-off-white"
        } ${compact ? "w-full py-2 px-1.5" : "w-full p-3"}`}
      >
        <span
          className={`flex items-center justify-center rounded-full border transition-all duration-200 ${
            compact ? "h-8 w-8" : "h-10 w-10"
          } ${
            done
              ? "border-primary-green bg-primary-green text-white scale-105"
              : "border-border-warm bg-off-white text-dark-green/70 group-hover:border-primary-green/50"
          }`}
        >
          {done ? (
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
        {!compact && (
          <span className="text-[11px] font-semibold text-dark-green/80 tabular-nums">
            {done
              ? isRtl
                ? "مكتمل ✓"
                : "Done ✓"
              : `${goal.targetMinutes} ${isRtl ? "د" : "min"}`}
          </span>
        )}
      </button>
    );
  };

  return (
    <section
      aria-label={isRtl ? "تقدم النشاط اليومي واللهب" : "Daily activity progress and flame"}
      className={`rounded-2xl border border-border-warm bg-white ${
        compact ? "p-3" : "p-5 sm:p-6"
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5">
          <Flame className="h-4 w-4 text-accent-orange" aria-hidden="true" />
          <h3 className={`font-extrabold text-dark-green ${compact ? "text-xs" : "text-base"}`}>
            {isRtl ? "النشاط اليومي" : "Daily Activity"}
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

      {/* Central Flame Surrounded by 4 Activity Circles */}
      <div className="grid grid-cols-3 items-center gap-2 sm:gap-3">
        <div className="space-y-2">{leftGoals.map(renderCircleButton)}</div>

        <div className="flex flex-col items-center justify-center text-center py-1">
          <div className="relative flex items-center justify-center">
            {stage === 4 && (
              <span
                aria-hidden="true"
                className="mizan-flame-celebrate-ring absolute inset-0 rounded-full border-2 border-accent-orange/60"
              />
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
                fill={stage >= 2 ? "currentColor" : "none"}
              />
            </div>
          </div>

          <p className={`mt-2 font-extrabold text-dark-green tabular-nums ${compact ? "text-xs" : "text-sm"}`}>
            {stage} / {activity.totalGoals}
          </p>
          <p className="text-[10px] font-semibold text-dark-green/80 tabular-nums">
            {activity.completionPct}%
          </p>
        </div>

        <div className="space-y-2">{rightGoals.map(renderCircleButton)}</div>
      </div>

      {/* Status & 4/4 Celebration Banner */}
      <div
        role="status"
        className={`mt-3 rounded-xl px-3 py-2 text-center font-semibold ${
          compact ? "text-[11px]" : "text-xs"
        } ${
          stage === 4
            ? "border border-primary-green/35 bg-primary-green/10 text-dark-green"
            : "bg-off-white text-dark-green/80"
        }`}
      >
        {stage === 4 && (
          <Sparkles className="inline-block me-1.5 h-3.5 w-3.5 text-accent-orange" aria-hidden="true" />
        )}
        {stageLabel}
      </div>
    </section>
  );
}
