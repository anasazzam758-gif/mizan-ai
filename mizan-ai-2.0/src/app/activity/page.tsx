"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";
import { localizeApiError } from "@/lib/i18n/error-messages";
import { getSportDefinition, type ActivityGoalConfig } from "@/lib/nutrition/sports-engine";
import {
  getFlameMotivation,
  type ActivityCategory,
  type ChallengeItem,
  type DailyFlameProgress,
  type MonthlyCommitmentReport,
  type StreakStats,
} from "@/lib/activity/activity-engine";
import {
  Flame,
  Trophy,
  Calendar,
  Award,
  CheckCircle2,
  Undo2,
  Sparkles,
  TrendingUp,
  RefreshCw,
  Dumbbell,
  HeartPulse,
  Footprints,
  Check,
  Target,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";

interface LoggedActivityItem {
  id: string;
  activityDate: string;
  category: string;
  activityType: string;
  durationMinutes: number;
  intensity: string;
  isRecovery: boolean;
}

interface AchievementItem {
  code: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  unlocked: boolean;
  unlockedAt: string | null;
}

interface MonthlyNutritionAnalytics {
  loggedDays30d: number;
  avgCaloriesPct: number;
  avgProteinPct: number;
  avgCarbsPct: number;
  avgFatPct: number;
}

interface ActivityApiPayload {
  date: string;
  timezone: string;
  primarySport: string;
  goals: ActivityGoalConfig[];
  flame: DailyFlameProgress;
  todaySummary: {
    activityDate: string;
    completedCategories: string[];
    completedCount: number;
    totalGoals: number;
    completionPct: number;
    allGoalsCompleted: boolean;
    qualifiesForStreak: boolean;
    isRecoveryDay: boolean;
  };
  todayItems: LoggedActivityItem[];
  streak: StreakStats;
  monthlyCommitment?: MonthlyCommitmentReport;
  monthlyNutrition?: MonthlyNutritionAnalytics;
  challenges: ChallengeItem[];
  achievements: AchievementItem[];
  newlyUnlocked: string[];
}

function getWorkoutIcon(cat: ActivityCategory) {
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

function MiniDonut({
  pct,
  color,
  track,
  label,
  sublabel,
}: {
  pct: number;
  color: string;
  track: string;
  label: string;
  sublabel: string;
}) {
  const safePct = Math.min(100, Math.max(0, Math.round(pct)));
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (safePct / 100) * c;
  return (
    <div className="flex flex-col items-center rounded-2xl border border-border-warm bg-white p-3.5 text-center shadow-[0_2px_10px_-6px_rgba(15,61,38,0.08)]">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <svg className="h-16 w-16 -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
          <circle cx="30" cy="30" r={r} stroke={track} strokeWidth="5.5" fill="none" />
          <circle
            cx="30"
            cy="30"
            r={r}
            stroke={color}
            strokeWidth="5.5"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
        <span dir="ltr" className="absolute text-xs font-extrabold text-dark-green tabular-nums">
          {safePct}%
        </span>
      </div>
      <p className="mt-2 text-xs font-extrabold text-dark-green">{label}</p>
      <p className="mt-0.5 text-[10.5px] font-semibold text-dark-green/75">{sublabel}</p>
    </div>
  );
}

function ActivityAnalyticsSkeleton() {
  return (
    <div className="min-h-screen bg-off-white" aria-busy="true" aria-label="Loading analytics">
      <div className="border-b border-border-warm bg-white px-4 py-3.5">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="h-7 w-40 rounded-xl bg-border-warm/60 animate-pulse" />
          <div className="h-6 w-24 rounded-lg bg-border-warm/60 animate-pulse" />
        </div>
      </div>
      <div className="mx-auto max-w-5xl px-4 py-6 space-y-6">
        <div className="h-52 rounded-3xl border border-border-warm bg-white p-6 animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-2xl border border-border-warm bg-white animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-3xl border border-border-warm bg-white animate-pulse" />
      </div>
    </div>
  );
}

export default function ActivityPage() {
  const { isRtl } = useLocale();
  const router = useRouter();
  const [data, setData] = useState<ActivityApiPayload | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [activeGraphIdx, setActiveGraphIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyCategory, setBusyCategory] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [formCategory, setFormCategory] = useState<ActivityGoalConfig["category"]>("sport_training");
  const [formType, setFormType] = useState("");
  const [formDuration, setFormDuration] = useState("45");
  const [formIntensity, setFormIntensity] = useState<"low" | "moderate" | "high">("moderate");
  const [formRecovery, setFormRecovery] = useState(false);

  const loadActivities = useCallback(
    async (dateOverride?: string | null) => {
      setErrorMsg(null);
      try {
        const qs = dateOverride ? `?date=${encodeURIComponent(dateOverride)}` : "";
        const res = await fetch(`/api/activities${qs}`, { cache: "no-store" });
        if (res.status === 401) {
          router.push("/sign-in");
          return;
        }
        if (!res.ok) {
          setErrorMsg(isRtl ? "تعذر تحميل بيانات النشاط حالياً." : "Failed to load activity analytics.");
          return;
        }
        const json: ActivityApiPayload = await res.json();
        setData(json);
        setSelectedDate(json.date);
        const defaultGoal = json.goals.find((g) => g.category === formCategory) || json.goals[0];
        if (defaultGoal && !formType) {
          setFormType(isRtl ? defaultGoal.labelAr : defaultGoal.labelEn);
          setFormDuration(String(defaultGoal.targetMinutes));
        }
      } catch {
        setErrorMsg(isRtl ? "تعذر الاتصال بالخادم." : "Network error loading activities.");
      } finally {
        setLoading(false);
      }
    },
    [router, isRtl, formCategory, formType]
  );

  useEffect(() => {
    loadActivities(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleToggleCategory(goal: ActivityGoalConfig, currentlyCompleted: boolean) {
    if (!data || busyCategory) return;
    setBusyCategory(goal.category);
    setErrorMsg(null);
    setToastMsg(null);

    const snapshot = data;
    const prevWorkouts = new Set(data.flame.completedWorkoutCategories ?? []);
    if (currentlyCompleted) {
      prevWorkouts.delete(goal.category);
    } else {
      prevWorkouts.add(goal.category);
    }
    const nextWorkouts = Array.from(prevWorkouts);
    const hasWorkout = nextWorkouts.length > 0;
    const totalGoals = data.flame.totalGoals || 5;
    const nextRings = data.flame.rings.map((r) =>
      r.id === "workout"
        ? {
            ...r,
            completed: hasWorkout,
            pct: hasWorkout ? 100 : 0,
            progressTextEn: hasWorkout ? `${nextWorkouts.length} done ✓` : "Pick 1 of 4",
            progressTextAr: hasWorkout ? `تم ${nextWorkouts.length} ✓` : "اختر 1 من 4",
          }
        : r
    );
    const nextCompletedRingIds = nextRings.filter((r) => r.completed).map((r) => r.id);
    const nextCount = nextCompletedRingIds.length;
    const nextPct = Math.round((nextCount / totalGoals) * 100);
    const nextMot = getFlameMotivation(nextCount, totalGoals);

    setData({
      ...data,
      flame: {
        ...data.flame,
        rings: nextRings,
        completedRingIds: nextCompletedRingIds,
        completedCount: nextCount,
        completionPct: nextPct,
        allGoalsCompleted: nextCount >= totalGoals,
        hasAnyWorkout: hasWorkout,
        completedWorkoutCategories: nextWorkouts,
        motivationEn: nextMot.en,
        motivationAr: nextMot.ar,
      },
    });

    try {
      const targetDate = selectedDate || data.date;
      const res = currentlyCompleted
        ? await fetch(
            `/api/activities?date=${encodeURIComponent(targetDate)}&category=${encodeURIComponent(goal.category)}`,
            { method: "DELETE" }
          )
        : await fetch("/api/activities", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              activityDate: targetDate,
              category: goal.category,
              activityType: isRtl ? goal.labelAr : goal.labelEn,
              durationMinutes: goal.targetMinutes,
              intensity: "moderate",
              isRecovery: false,
            }),
          });
      if (!res.ok) {
        setData(snapshot);
        const err = await res.json().catch(() => ({}));
        setErrorMsg(
          localizeApiError(
            err.errorCode,
            err.error,
            isRtl,
            "تعذر تحديث النشاط.",
            "Failed to update activity."
          )
        );
        return;
      }
      const updated: ActivityApiPayload = await res.json();
      setData(updated);
      setToastMsg(
        currentlyCompleted
          ? isRtl
            ? "تم التراجع عن النشاط بنجاح."
            : "Activity unmarked."
          : isRtl
          ? updated.flame.motivationAr
          : updated.flame.motivationEn
      );
    } catch {
      setData(snapshot);
      setErrorMsg(isRtl ? "تعذر الاتصال بالخادم." : "Network error updating activity.");
    } finally {
      setBusyCategory(null);
    }
  }

  async function handleCustomLog(e: React.FormEvent) {
    e.preventDefault();
    if (!data || busyCategory) return;
    setBusyCategory(formCategory);
    setErrorMsg(null);
    setToastMsg(null);
    try {
      const res = await fetch("/api/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityDate: selectedDate || data.date,
          category: formCategory,
          activityType: formType.trim() || formCategory,
          durationMinutes: Number(formDuration) || 30,
          intensity: formIntensity,
          isRecovery: formRecovery,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(
          localizeApiError(
            err.errorCode,
            err.error,
            isRtl,
            "تعذر تسجيل النشاط.",
            "Failed to log activity."
          )
        );
        return;
      }
      const updated: ActivityApiPayload = await res.json();
      setData(updated);
      setToastMsg(isRtl ? updated.flame.motivationAr : updated.flame.motivationEn);
    } catch {
      setErrorMsg(isRtl ? "تعذر الاتصال بالخادم." : "Network error.");
    } finally {
      setBusyCategory(null);
    }
  }

  if (loading) {
    return <ActivityAnalyticsSkeleton />;
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-off-white flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-3xl border border-border-warm bg-white p-6 text-center space-y-4 shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-accent-orange-hover">
            <Flame className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-extrabold text-dark-green">
            {errorMsg || (isRtl ? "تعذر تحميل بيانات النشاط." : "Failed to load activity analytics.")}
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                loadActivities(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary-green px-4 py-2 text-xs font-bold text-white hover:bg-dark-green transition cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {isRtl ? "إعادة المحاولة" : "Retry"}
            </button>
            <Link
              href="/"
              className="rounded-xl border border-border-warm px-4 py-2 text-xs font-bold text-dark-green hover:bg-off-white transition"
            >
              {isRtl ? "العودة للمحادثة" : "Back to Chat"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sportDef = getSportDefinition(data.primarySport);
  const monthly = data.monthlyCommitment;
  const nutrition = data.monthlyNutrition;
  const dailyPoints = monthly?.dailyBreakdown ?? [];
  const commitPct = monthly?.commitmentPct ?? 0;

  // Monthly hero commitment ring geometry
  const heroR = 54;
  const heroC = 2 * Math.PI * heroR;
  const heroOffset = heroC - (Math.min(100, commitPct) / 100) * heroC;

  // Pure SVG Area/Spline Trend Chart geometry (0 KB chart library!)
  const chartW = 640;
  const chartH = 190;
  const padX = 28;
  const padY = 20;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;
  const pointsCount = Math.max(1, dailyPoints.length);
  const chartCoords = dailyPoints.map((pt, idx) => {
    const x =
      pointsCount === 1
        ? padX + plotW / 2
        : padX + (idx / (pointsCount - 1)) * plotW;
    const y = padY + plotH - (Math.min(100, Math.max(0, pt.pct)) / 100) * plotH;
    return { ...pt, x, y };
  });

  const linePath =
    chartCoords.length > 0
      ? chartCoords.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")
      : "";
  const areaPath =
    chartCoords.length > 0
      ? `${linePath} L ${chartCoords[chartCoords.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${chartCoords[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`
      : "";

  const inspectedPoint =
    activeGraphIdx !== null && chartCoords[activeGraphIdx]
      ? chartCoords[activeGraphIdx]
      : chartCoords[chartCoords.length - 1] ?? null;

  const completedWorkouts = new Set(data.flame.completedWorkoutCategories ?? []);

  return (
    <div className="min-h-screen bg-off-white">
      <header className="sticky top-0 z-20 border-b border-border-warm bg-white/95 backdrop-blur-md px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <div>
              <h1 className="text-sm sm:text-base font-extrabold leading-tight">
                {isRtl ? "التحليل الشهري والأداء" : "Monthly Analytics & Streak"}
              </h1>
              <p className="text-[11px] font-semibold text-dark-green/75">
                {isRtl ? sportDef.nameAr : sportDef.nameEn}
              </p>
            </div>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-off-white px-3 py-1.5 text-xs font-bold text-primary-green hover:bg-white transition"
          >
            {isRtl ? <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            {isRtl ? "المحادثة" : "Chat"}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8 space-y-6">
        {errorMsg && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800">
            {errorMsg}
          </div>
        )}
        {toastMsg && (
          <div role="status" className="flex items-center gap-2 rounded-2xl border border-primary-green/30 bg-emerald-50 px-4 py-3 text-xs font-bold text-dark-green">
            <Sparkles className="h-4 w-4 text-accent-orange shrink-0" aria-hidden="true" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* HERO SECTION — Monthly Commitment Ring + Rank + 4 KPI Tiles */}
        <section className="rounded-3xl border border-border-warm bg-white p-6 shadow-[0_6px_28px_-14px_rgba(15,61,38,0.16)]">
          <div className="grid gap-6 md:grid-cols-[200px_1fr] items-center">
            {/* Hero Radial Ring */}
            <div className="flex flex-col items-center">
              <div className="relative flex h-36 w-36 items-center justify-center">
                <svg className="h-36 w-36 -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
                  <circle cx="66" cy="66" r={heroR} stroke="#E5ECE7" strokeWidth="10" fill="none" />
                  <circle
                    cx="66"
                    cy="66"
                    r={heroR}
                    stroke="#1E7A4C"
                    strokeWidth="10"
                    strokeLinecap="round"
                    fill="none"
                    strokeDasharray={heroC}
                    strokeDashoffset={heroOffset}
                    className="transition-all duration-700 ease-out"
                  />
                </svg>
                <div className="absolute text-center">
                  <p dir="ltr" className="text-3xl font-extrabold text-dark-green tabular-nums leading-none">
                    {commitPct}%
                  </p>
                  <p className="mt-1 text-[10.5px] font-bold text-primary-green">
                    {isRtl ? "التزام الشهر" : "Monthly Score"}
                  </p>
                </div>
              </div>
              {monthly && (
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-off-white border border-border-warm px-3 py-1 text-[11px] font-extrabold text-dark-green">
                  <span>{monthly.tier.badge}</span>
                  <span>{isRtl ? monthly.tier.titleAr : monthly.tier.titleEn}</span>
                </span>
              )}
            </div>

            {/* Summary & KPIs */}
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-extrabold text-dark-green tracking-tight">
                    {isRtl
                      ? `محصلة أدائك الشهري (${monthly?.monthKey ?? data.date.slice(0, 7)})`
                      : `Your Monthly Performance (${monthly?.monthKey ?? data.date.slice(0, 7)})`}
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-dark-green/80 leading-relaxed">
                  {monthly
                    ? isRtl
                      ? monthly.tier.messageAr
                      : monthly.tier.messageEn
                    : isRtl
                    ? "كل هدف يومي يضيف 20% نحو يوم خارق 100% — السعرات + البروتين + الكارب + الدهون + النشاط البدني."
                    : "Each daily pillar adds 20% toward a 100% blazing day — Calories, Protein, Carbs, Fat, and Daily Activity."}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-border-warm bg-off-white/80 p-3.5">
                  <p className="text-[11px] font-bold text-dark-green/75 flex items-center gap-1">
                    <Flame className="h-3.5 w-3.5 text-accent-orange" aria-hidden="true" />
                    {isRtl ? "السلسلة الحالية" : "Current Streak"}
                  </p>
                  <p dir="ltr" className="mt-1 text-xl font-extrabold text-dark-green tabular-nums">
                    {data.streak.currentStreak} {isRtl ? "يوم" : "d"}
                  </p>
                </div>
                <div className="rounded-2xl border border-border-warm bg-off-white/80 p-3.5">
                  <p className="text-[11px] font-bold text-dark-green/75 flex items-center gap-1">
                    <Trophy className="h-3.5 w-3.5 text-primary-green" aria-hidden="true" />
                    {isRtl ? "أطول سلسلة" : "Best Streak"}
                  </p>
                  <p dir="ltr" className="mt-1 text-xl font-extrabold text-dark-green tabular-nums">
                    {data.streak.longestStreak} {isRtl ? "يوم" : "d"}
                  </p>
                </div>
                <div className="rounded-2xl border border-border-warm bg-off-white/80 p-3.5">
                  <p className="text-[11px] font-bold text-dark-green/75 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary-green" aria-hidden="true" />
                    {isRtl ? "أيام خارقة 100%" : "Perfect 100% Days"}
                  </p>
                  <p dir="ltr" className="mt-1 text-xl font-extrabold text-dark-green tabular-nums">
                    {monthly?.fullDays ?? data.streak.totalCompletedDays}
                  </p>
                </div>
                <div className="rounded-2xl border border-border-warm bg-off-white/80 p-3.5">
                  <p className="text-[11px] font-bold text-dark-green/75 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-accent-orange" aria-hidden="true" />
                    {isRtl ? "معدل الأسبوع" : "Weekly Avg"}
                  </p>
                  <p dir="ltr" className="mt-1 text-xl font-extrabold text-primary-green tabular-nums">
                    {data.streak.weeklyAvgCompletionPct}%
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5-PILLAR MONTHLY ADHERENCE DONUT ANALYTICS */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-dark-green">
              {isRtl ? "تحليل التزامك عبر الأركان الخمسة (آخر 30 يوماً)" : "5-Pillar Monthly Adherence (Last 30 Days)"}
            </h2>
            <span className="text-[11px] font-bold text-dark-green/75">
              {isRtl ? "كل ركن = 20% من الشعلة" : "Each pillar = 20% of daily flame"}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <MiniDonut
              pct={nutrition?.avgCaloriesPct ?? 0}
              color="#1E7A4C"
              track="#E5ECE7"
              label={isRtl ? "السعرات" : "Calories"}
              sublabel={isRtl ? "متوسط 30 يوم" : "30d average"}
            />
            <MiniDonut
              pct={nutrition?.avgProteinPct ?? 0}
              color="#0D9488"
              track="#E6F4F1"
              label={isRtl ? "البروتين" : "Protein"}
              sublabel={isRtl ? "متوسط 30 يوم" : "30d average"}
            />
            <MiniDonut
              pct={nutrition?.avgCarbsPct ?? 0}
              color="#EA580C"
              track="#FDECE3"
              label={isRtl ? "الكارب" : "Carbs"}
              sublabel={isRtl ? "متوسط 30 يوم" : "30d average"}
            />
            <MiniDonut
              pct={nutrition?.avgFatPct ?? 0}
              color="#0F3D26"
              track="#E5EBE7"
              label={isRtl ? "الدهون" : "Fat"}
              sublabel={isRtl ? "متوسط 30 يوم" : "30d average"}
            />
            <MiniDonut
              pct={
                monthly && monthly.elapsedDays > 0
                  ? Math.round((monthly.activeDays / monthly.elapsedDays) * 100)
                  : 0
              }
              color="#C2410C"
              track="#FDECE3"
              label={isRtl ? "أيام النشاط" : "Active Days"}
              sublabel={
                monthly
                  ? `${monthly.activeDays}/${monthly.elapsedDays}`
                  : "0/30"
              }
            />
          </div>
        </section>

        {/* INTERACTIVE MONTHLY TREND GRAPH (Pure SVG Area + Spline) */}
        {chartCoords.length > 0 && (
          <section className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 space-y-4 shadow-[0_2px_14px_-8px_rgba(15,61,38,0.1)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary-green" aria-hidden="true" />
                <h2 className="text-sm font-extrabold text-dark-green">
                  {isRtl ? "مخطط تقدّمك اليومي هذا الشهر" : "Monthly Daily Progress Graph"}
                </h2>
              </div>
              {inspectedPoint && (
                <div className="rounded-full bg-off-white border border-border-warm px-3 py-1 text-[11px] font-bold text-dark-green tabular-nums">
                  {isRtl
                    ? `اليوم ${inspectedPoint.dayNumber} (${inspectedPoint.date}): ${inspectedPoint.pct}% (${inspectedPoint.completedCount}/${inspectedPoint.totalGoals})`
                    : `Day ${inspectedPoint.dayNumber} (${inspectedPoint.date}): ${inspectedPoint.pct}% (${inspectedPoint.completedCount}/${inspectedPoint.totalGoals})`}
                </div>
              )}
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                role="img"
                aria-label={isRtl ? "رسم بياني لمستوى الالتزام اليومي خلال الشهر" : "Monthly daily completion trend chart"}
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[320px] h-48"
              >
                <defs>
                  <linearGradient id="mizanAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1E7A4C" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#1E7A4C" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {/* Horizontal 25/50/75/100 guide lines */}
                {[0, 25, 50, 75, 100].map((v) => {
                  const y = padY + plotH - (v / 100) * plotH;
                  return (
                    <g key={v}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={chartW - padX}
                        y2={y}
                        stroke="#E5ECE7"
                        strokeDasharray={v === 0 ? undefined : "4 4"}
                        strokeWidth="1"
                      />
                      <text
                        x={4}
                        y={y + 3}
                        fontSize="9"
                        fill="#0F3D26"
                        opacity="0.65"
                      >
                        {v}%
                      </text>
                    </g>
                  );
                })}

                <path d={areaPath} fill="url(#mizanAreaGrad)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#1E7A4C"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {chartCoords.map((pt, idx) => {
                  const isActive = inspectedPoint?.date === pt.date;
                  return (
                    <g
                      key={pt.date}
                      onMouseEnter={() => setActiveGraphIdx(idx)}
                      onClick={() => setActiveGraphIdx(idx)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActive ? 5.5 : 3.5}
                        fill={pt.pct >= 100 ? "#C2410C" : "#1E7A4C"}
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>
        )}

        {/* TODAY'S 5-PILLAR BREAKDOWN + VERTICAL WORKOUT PICKER + CUSTOM LOG */}
        <section className="grid gap-6 lg:grid-cols-2">
          {/* Today's 5 Pillars & Stacked Vertical Workouts */}
          <div className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-accent-orange" aria-hidden="true" />
                <h2 className="text-sm font-extrabold text-dark-green">
                  {isRtl ? `شعلة اليوم (${data.flame.completedCount}/${data.flame.totalGoals})` : `Today's Flame (${data.flame.completedCount}/${data.flame.totalGoals})`}
                </h2>
              </div>
              <span dir="ltr" className="rounded-full bg-emerald-50 border border-primary-green/25 px-3 py-0.5 text-xs font-extrabold text-primary-green tabular-nums">
                {data.flame.completionPct}%
              </span>
            </div>

            <div className="space-y-2">
              {data.flame.rings.map((ring) => (
                <div
                  key={ring.id}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                    ring.completed
                      ? "border-primary-green/40 bg-emerald-50/60"
                      : "border-border-warm bg-off-white/70"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full ${
                        ring.completed ? "bg-primary-green text-white" : "bg-white border border-border-warm text-dark-green/60"
                      }`}
                    >
                      {ring.completed ? <Check className="h-3 w-3" aria-hidden="true" /> : <Target className="h-3 w-3" aria-hidden="true" />}
                    </span>
                    <span className="font-bold text-dark-green">
                      {isRtl ? ring.labelAr : ring.labelEn}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span dir="ltr" className="text-[11px] font-semibold text-dark-green/80 tabular-nums">
                      {isRtl ? ring.progressTextAr : ring.progressTextEn}
                    </span>
                    <span dir="ltr" className="rounded-md bg-white border border-border-warm px-1.5 py-0.5 text-[10px] font-extrabold text-primary-green tabular-nums">
                      {ring.completed ? "+20%" : "0%"}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Clean Vertical Stack of 4 Workouts */}
            <div className="space-y-2 pt-2 border-t border-border-warm">
              <p className="text-xs font-extrabold text-dark-green">
                {isRtl ? "اختر نشاطاً واحداً اليوم لتفعيل ركن النشاط (+20%):" : "Pick any 1 workout today to complete the Activity pillar (+20%):"}
              </p>
              <div className="flex flex-col gap-2">
                {data.goals.map((goal) => {
                  const done = completedWorkouts.has(goal.category);
                  const Icon = getWorkoutIcon(goal.category);
                  return (
                    <button
                      key={goal.category}
                      type="button"
                      disabled={busyCategory === goal.category}
                      aria-pressed={done}
                      onClick={() => handleToggleCategory(goal, done)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs text-start transition cursor-pointer disabled:opacity-60 ${
                        done
                          ? "border-primary-green bg-primary-green/10 text-dark-green font-bold"
                          : "border-border-warm bg-off-white/75 text-dark-green hover:bg-white font-semibold"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-full ${
                            done ? "bg-primary-green text-white" : "bg-white border border-border-warm text-dark-green/80"
                          }`}
                        >
                          {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                        </span>
                        <span>{isRtl ? goal.labelAr : goal.labelEn}</span>
                      </span>
                      <span dir="ltr" className="text-[11px] font-bold text-dark-green/75 tabular-nums">
                        {goal.targetMinutes} {isRtl ? "د" : "min"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Custom Activity Logger + Today's Logged Activities */}
          <div className="space-y-6">
            <form
              onSubmit={handleCustomLog}
              className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 space-y-4"
            >
              <div>
                <h2 className="text-sm font-extrabold text-dark-green">
                  {isRtl ? "تسجيل نشاط تفصيلي أو استشفاء" : "Log Detailed Activity or Recovery"}
                </h2>
                <p className="mt-0.5 text-xs text-dark-green/75">
                  {isRtl
                    ? "لا يُشترط التمرين الشاق يومياً — جلسات المشي والاستشفاء تحتسب أيضاً."
                    : "High intensity isn't required daily — walking and recovery count too."}
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label htmlFor="act-cat" className="block text-xs font-bold text-dark-green mb-1">
                    {isRtl ? "فئة النشاط" : "Activity Category"}
                  </label>
                  <select
                    id="act-cat"
                    value={formCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as ActivityGoalConfig["category"];
                      setFormCategory(nextCat);
                      const match = data.goals.find((g) => g.category === nextCat);
                      if (match) {
                        setFormType(isRtl ? match.labelAr : match.labelEn);
                        setFormDuration(String(match.targetMinutes));
                      }
                    }}
                    className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs font-semibold text-dark-green"
                  >
                    {data.goals.map((g) => (
                      <option key={g.category} value={g.category}>
                        {isRtl ? g.labelAr : g.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="act-dur" className="block text-xs font-bold text-dark-green mb-1">
                      {isRtl ? "المدة (دقيقة)" : "Duration (min)"}
                    </label>
                    <input
                      id="act-dur"
                      type="number"
                      min={1}
                      max={600}
                      value={formDuration}
                      onChange={(e) => setFormDuration(e.target.value)}
                      className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs font-semibold text-dark-green tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="act-int" className="block text-xs font-bold text-dark-green mb-1">
                      {isRtl ? "الشدة" : "Intensity"}
                    </label>
                    <select
                      id="act-int"
                      value={formIntensity}
                      onChange={(e) => setFormIntensity(e.target.value as "low" | "moderate" | "high")}
                      className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs font-semibold text-dark-green"
                    >
                      <option value="low">{isRtl ? "خفيفة" : "Low"}</option>
                      <option value="moderate">{isRtl ? "متوسطة" : "Moderate"}</option>
                      <option value="high">{isRtl ? "عالية" : "High"}</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 rounded-xl border border-border-warm bg-off-white/75 px-3 py-2 text-xs font-semibold text-dark-green cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formRecovery}
                    onChange={(e) => setFormRecovery(e.target.checked)}
                    className="accent-primary-green"
                  />
                  {isRtl ? "جلسة استشفاء أو إطالة نشطة" : "Active recovery / mobility session"}
                </label>

                <button
                  type="submit"
                  disabled={Boolean(busyCategory)}
                  className="w-full rounded-xl bg-accent-orange py-2.5 text-xs font-bold text-white hover:bg-accent-orange-hover transition cursor-pointer disabled:opacity-60"
                >
                  {busyCategory
                    ? isRtl
                      ? "جاري الحفظ..."
                      : "Saving..."
                    : isRtl
                    ? "تسجيل النشاط الآن"
                    : "Log Activity Now"}
                </button>
              </div>
            </form>

            {/* Logged Today List */}
            {data.todayItems.length > 0 && (
              <div className="rounded-3xl border border-border-warm bg-white p-5 space-y-2.5">
                <h3 className="text-xs font-extrabold text-dark-green">
                  {isRtl ? `أنشطة اليوم المسجلة (${data.todayItems.length})` : `Logged Today (${data.todayItems.length})`}
                </h3>
                <div className="space-y-2">
                  {data.todayItems.map((item) => {
                    const goalObj = data.goals.find((g) => g.category === item.category);
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-bold text-dark-green">{item.activityType}</p>
                          <p className="text-[10.5px] text-dark-green/75 tabular-nums">
                            {item.durationMinutes} {isRtl ? "دقيقة" : "min"} · {item.intensity}
                          </p>
                        </div>
                        {goalObj && (
                          <button
                            type="button"
                            onClick={() => handleToggleCategory(goalObj, true)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-white px-2.5 py-1 text-[10.5px] font-bold text-dark-green/80 hover:text-red-700 cursor-pointer"
                          >
                            <Undo2 className="h-3 w-3" aria-hidden="true" />
                            {isRtl ? "تراجع" : "Undo"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* CHALLENGES & ACHIEVEMENTS */}
        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 space-y-3">
            <h2 className="text-sm font-extrabold text-dark-green flex items-center gap-2">
              <Target className="h-4 w-4 text-primary-green" aria-hidden="true" />
              {isRtl ? "تحدياتك الحالية" : "Active Challenges"}
            </h2>
            <div className="space-y-2.5">
              {data.challenges.map((ch) => (
                <div key={ch.id} className="rounded-2xl border border-border-warm bg-off-white/75 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-dark-green">
                    <span>{isRtl ? ch.titleAr : ch.titleEn}</span>
                    <span dir="ltr" className="text-primary-green tabular-nums">{ch.pct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white border border-border-warm overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary-green transition-all duration-500"
                      style={{ width: `${ch.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 space-y-3">
            <h2 className="text-sm font-extrabold text-dark-green flex items-center gap-2">
              <Award className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              {isRtl ? "الأوسمة والإنجازات" : "Achievements & Badges"}
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {data.achievements.slice(0, 6).map((a) => (
                <div
                  key={a.code}
                  className={`rounded-2xl border p-3 text-xs ${
                    a.unlocked
                      ? "border-primary-green/35 bg-emerald-50/60 text-dark-green"
                      : "border-border-warm bg-off-white/60 text-dark-green/70"
                  }`}
                >
                  <p className="font-extrabold truncate">{isRtl ? a.titleAr : a.titleEn}</p>
                  <p className="mt-0.5 text-[10.5px] leading-snug line-clamp-2">
                    {isRtl ? a.descriptionAr : a.descriptionEn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
