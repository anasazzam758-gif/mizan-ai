"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";
import { ActivityFlameWidget } from "@/components/ActivityFlameWidget";
import { localizeApiError } from "@/lib/i18n/error-messages";
import { getSportDefinition, type ActivityGoalConfig } from "@/lib/nutrition/sports-engine";
import {
  MONTHLY_COMMITMENT_TIERS,
  getFlameMotivation,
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
  HeartHandshake,
  Target,
  Sparkles,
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
  challenges: ChallengeItem[];
  achievements: AchievementItem[];
  newlyUnlocked: string[];
}

export default function ActivityPage() {
  const { isRtl } = useLocale();
  const router = useRouter();
  const [data, setData] = useState<ActivityApiPayload | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyCategory, setBusyCategory] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Quick customizable log form state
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
        const res = await fetch(`/api/activities${qs}`);
        if (res.status === 401) {
          router.push("/sign-in");
          return;
        }
        if (!res.ok) {
          setErrorMsg(isRtl ? "تعذر تحميل بيانات النشاط." : "Failed to load activity data.");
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

    // 0ms Instant Optimistic UI update so clicking feels instantaneous!
    const snapshot = data;
    const prevWorkouts = new Set(data.flame.completedWorkoutCategories ?? []);
    if (currentlyCompleted) {
      prevWorkouts.delete(goal.category);
    } else {
      prevWorkouts.add(goal.category);
    }
    const nextWorkouts = Array.from(prevWorkouts);
    const hasWorkout = nextWorkouts.length > 0;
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
    const nextPct = Math.round((nextCount / 4) * 100);
    const nextMot = getFlameMotivation(nextCount);

    setData({
      ...data,
      flame: {
        ...data.flame,
        completedCount: nextCount,
        completionPct: nextPct,
        allGoalsCompleted: nextCount === 4,
        completedRingIds: nextCompletedRingIds,
        completedWorkoutCategories: nextWorkouts,
        rings: nextRings,
        motivationEn: nextMot.en,
        motivationAr: nextMot.ar,
      },
      todaySummary: {
        ...data.todaySummary,
        completedCount: nextCount,
        completionPct: nextPct,
        allGoalsCompleted: nextCount === 4,
        completedCategories: nextCompletedRingIds,
      },
    });
    if (!currentlyCompleted) {
      setToastMsg(isRtl ? nextMot.ar : nextMot.en);
    }

    try {
      const targetDate = selectedDate || snapshot.date;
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
            "تعذر تحديث النشاط اليومي حالياً.",
            "Failed to update activity."
          )
        );
        return;
      }
      const updated: ActivityApiPayload = await res.json();
      setData(updated);
      if (updated.newlyUnlocked?.length > 0) {
        setToastMsg(
          isRtl
            ? "عشت يا بطل! إنجاز جديد مفتوح — واصل التألق! 🏆🔥"
            : "Unstoppable champ! New achievement unlocked! 🏆🔥"
        );
      } else if (!currentlyCompleted) {
        setToastMsg(isRtl ? updated.flame.motivationAr : updated.flame.motivationEn);
      }
    } catch {
      setData(snapshot);
      setErrorMsg(isRtl ? "تعذر الاتصال بالخادم." : "Network error updating activity.");
    } finally {
      setBusyCategory(null);
    }
  }

  async function handleCustomLogSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!data || busyCategory) return;
    setBusyCategory(formCategory);
    setErrorMsg(null);
    setToastMsg(null);
    try {
      const goal = data.goals.find((g) => g.category === formCategory);
      const res = await fetch("/api/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityDate: selectedDate || data.date,
          category: formCategory,
          activityType: formType.trim() || (goal ? (isRtl ? goal.labelAr : goal.labelEn) : formCategory),
          durationMinutes: Number(formDuration) || 30,
          intensity: formRecovery ? "low" : formIntensity,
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
            "تعذر تسجيل النشاط حالياً.",
            "Failed to log activity."
          )
        );
        return;
      }
      const updated: ActivityApiPayload = await res.json();
      setData(updated);
      setToastMsg(isRtl ? updated.flame.motivationAr : updated.flame.motivationEn);
    } catch {
      setErrorMsg(isRtl ? "تعذر الاتصال بالخادم." : "Network error logging activity.");
    } finally {
      setBusyCategory(null);
    }
  }

  if (loading) {
    return (
      <div role="status" className="p-10 text-center text-sm text-dark-green">
        {isRtl ? "جاري تحميل لوحة النشاط والسلسلة..." : "Loading activity & streak dashboard..."}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-10 text-center space-y-3">
        <p role="alert" className="text-sm font-bold text-red-700">
          {errorMsg || (isRtl ? "تعذر تحميل البيانات." : "Unable to load activity data.")}
        </p>
        <Link href="/" className="text-xs font-bold text-primary-green hover:underline">
          {isRtl ? "العودة للمحادثة" : "Back to Chat"}
        </Link>
      </div>
    );
  }

  const sportDef = getSportDefinition(data.primarySport);
  const dailyChallenges = data.challenges.filter((c) => c.scope === "daily");
  const weeklyChallenges = data.challenges.filter((c) => c.scope === "weekly");

  return (
    <div className="min-h-screen bg-off-white">
      <header className="border-b border-border-warm bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <h1 className="text-base font-extrabold">
              {isRtl ? "النشاط اليومي والسلسلة" : "Daily Activity & Streak"}
            </h1>
          </Link>
          <div className="flex items-center gap-4 text-xs font-bold">
            <Link href="/profile" className="text-dark-green/80 hover:text-primary-green hover:underline">
              {isRtl ? `رياضتي: ${sportDef.nameAr}` : `Sport: ${sportDef.nameEn}`}
            </Link>
            <Link href="/" className="text-primary-green hover:underline">
              {isRtl ? "العودة للمحادثة" : "Back to Chat"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8 space-y-6">
        {errorMsg && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-800">
            {errorMsg}
          </div>
        )}
        {toastMsg && (
          <div role="status" className="rounded-2xl border border-primary-green/30 bg-primary-green/10 px-4 py-3 text-xs font-bold text-dark-green flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-orange" aria-hidden="true" />
            {toastMsg}
          </div>
        )}

        {/* Streak & Weekly Stats Strip */}
        <section
          aria-label={isRtl ? "إحصائيات السلسلة والالتزام" : "Streak and consistency statistics"}
          className="grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          <div className="rounded-2xl border border-border-warm bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-dark-green/75">
              <Flame className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              {isRtl ? "السلسلة الحالية" : "Current Streak"}
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-dark-green tabular-nums">
              {data.streak.currentStreak}{" "}
              <span className="text-xs font-bold text-dark-green/80">{isRtl ? "يوم" : "days"}</span>
            </p>
          </div>

          <div className="rounded-2xl border border-border-warm bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-dark-green/80">
              <Trophy className="h-4 w-4 text-primary-green" aria-hidden="true" />
              {isRtl ? "أطول سلسلة" : "Longest Streak"}
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-dark-green tabular-nums">
              {data.streak.longestStreak}{" "}
              <span className="text-xs font-bold text-dark-green/80">{isRtl ? "يوم" : "days"}</span>
            </p>
          </div>

          <div className="rounded-2xl border border-border-warm bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-dark-green/80">
              <CheckCircle2 className="h-4 w-4 text-primary-green" aria-hidden="true" />
              {isRtl ? "إجمالي الأيام 4/4" : "Total Full Days"}
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-dark-green tabular-nums">
              {data.streak.totalCompletedDays}
            </p>
          </div>

          <div className="rounded-2xl border border-border-warm bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-dark-green/80">
              <Calendar className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              {isRtl ? "إنجاز الأسبوع" : "Weekly Rate"}
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-dark-green tabular-nums">
              {data.streak.weeklyAvgCompletionPct}%
            </p>
            <p className="text-[11px] font-semibold text-dark-green/80 tabular-nums">
              {data.streak.weeklyCompletedDays}/7 {isRtl ? "أيام مكتملة" : "full days"}
            </p>
          </div>
        </section>

        {/* Main Activity Grid: Flame Widget + Custom Activity Logger */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <ActivityFlameWidget
              activity={{
                date: data.date,
                completedCount: data.flame.completedCount,
                totalGoals: data.flame.totalGoals,
                completionPct: data.flame.completionPct,
                allGoalsCompleted: data.flame.allGoalsCompleted,
                currentStreak: data.streak.currentStreak,
                longestStreak: data.streak.longestStreak,
                completedCategories: data.flame.completedRingIds,
                completedWorkoutCategories: data.flame.completedWorkoutCategories,
                rings: data.flame.rings,
                motivationEn: data.flame.motivationEn,
                motivationAr: data.flame.motivationAr,
                goals: data.goals,
              }}
              isRtl={isRtl}
              busyCategory={busyCategory}
              onToggleCategory={handleToggleCategory}
            />

            {/* Completed Activities List with Undo */}
            <section className="rounded-2xl border border-border-warm bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-dark-green">
                  {isRtl ? `الأنشطة المسجّلة ليوم ${data.date}` : `Completed Activities (${data.date})`}
                </h2>
                <span className="text-xs font-semibold text-dark-green/80">
                  {data.timezone}
                </span>
              </div>

              {data.todayItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-warm bg-off-white p-4 text-center text-xs text-dark-green/75">
                  {isRtl
                    ? "اضغط على أي دائرة نشاط أعلاه أو سجّل تفاصيل تمرينك لإشعال اللهب اليومي."
                    : "Click any activity circle above or log custom details to ignite your daily flame."}
                </p>
              ) : (
                <div className="space-y-2">
                  {data.todayItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border-warm bg-off-white px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-dark-green truncate">
                          {item.activityType}
                          {item.isRecovery && (
                            <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-primary-green/15 px-2 py-0.5 text-[10px] font-bold text-primary-green">
                              <HeartHandshake className="h-3 w-3" aria-hidden="true" />
                              {isRtl ? "استشفاء" : "Recovery"}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-dark-green/80 tabular-nums">
                          {item.durationMinutes} {isRtl ? "دقيقة" : "min"} ·{" "}
                          {item.intensity === "high"
                            ? isRtl
                              ? "شدة عالية"
                              : "High"
                            : item.intensity === "low"
                            ? isRtl
                              ? "شدة خفيفة"
                              : "Low"
                            : isRtl
                            ? "شدة متوسطة"
                            : "Moderate"}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyCategory === item.category}
                        onClick={() => {
                          const goal = data.goals.find((g) => g.category === item.category);
                          if (goal) handleToggleCategory(goal, true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-white px-2.5 py-1.5 text-[11px] font-bold text-dark-green hover:text-red-700 cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {isRtl ? "تراجع" : "Undo"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Customizable Activity Logger (Duration, Type, Intensity, Recovery Option) */}
          <form
            onSubmit={handleCustomLogSubmit}
            className="lg:col-span-5 rounded-2xl border border-border-warm bg-white p-5 space-y-4 self-start"
          >
            <div>
              <h2 className="text-sm font-extrabold text-dark-green">
                {isRtl ? "تسجيل تفاصيل نشاط أو يوم استشفاء" : "Log Detailed Activity or Recovery"}
              </h2>
              <p className="mt-1 text-xs text-dark-green/75 leading-relaxed">
                {isRtl
                  ? "لا يلزم التمرين العالي كل يوم — يمكنك تسجيل جلسة مرونة أو استشفاء خفيفة."
                  : "High intensity isn't required daily—recovery and mobility sessions count too."}
              </p>
            </div>

            <div>
              <label htmlFor="act-category" className="block text-xs font-bold mb-1">
                {isRtl ? "فئة الهدف" : "Activity Goal Category"}
              </label>
              <select
                id="act-category"
                value={formCategory}
                onChange={(e) => {
                  const cat = e.target.value as ActivityGoalConfig["category"];
                  setFormCategory(cat);
                  const found = data.goals.find((g) => g.category === cat);
                  if (found) {
                    setFormType(isRtl ? found.labelAr : found.labelEn);
                    setFormDuration(String(found.targetMinutes));
                  }
                }}
                className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm"
              >
                {data.goals.map((g) => (
                  <option key={g.category} value={g.category}>
                    {isRtl ? g.labelAr : g.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="act-type" className="block text-xs font-bold mb-1">
                {isRtl ? "نوع النشاط" : "Activity Type"}
              </label>
              <input
                id="act-type"
                type="text"
                maxLength={100}
                value={formType}
                onChange={(e) => setFormType(e.target.value)}
                placeholder={isRtl ? "مثال: تدريب كرة قدم أو مشي سريع" : "e.g. Football drills or brisk walk"}
                className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="act-duration" className="block text-xs font-bold mb-1">
                  {isRtl ? "المدة (دقيقة)" : "Duration (min)"}
                </label>
                <input
                  id="act-duration"
                  type="text"
                  inputMode="numeric"
                  placeholder="30"
                  value={formDuration}
                  onChange={(e) => setFormDuration(e.target.value.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, ""))}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="act-intensity" className="block text-xs font-bold mb-1">
                  {isRtl ? "الشدة" : "Intensity"}
                </label>
                <select
                  id="act-intensity"
                  value={formIntensity}
                  onChange={(e) => setFormIntensity(e.target.value as "low" | "moderate" | "high")}
                  disabled={formRecovery}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm disabled:opacity-60"
                >
                  <option value="low">{isRtl ? "خفيفة" : "Low"}</option>
                  <option value="moderate">{isRtl ? "متوسطة" : "Moderate"}</option>
                  <option value="high">{isRtl ? "عالية" : "High"}</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-border-warm bg-off-white px-3 py-2.5 text-xs font-semibold text-dark-green cursor-pointer">
              <input
                type="checkbox"
                checked={formRecovery}
                onChange={(e) => setFormRecovery(e.target.checked)}
                className="h-4 w-4 accent-primary-green"
              />
              <span>
                {isRtl ? "جلسة استشفاء / مرونة خفيفة (Recovery Day)" : "Active recovery / mobility session"}
              </span>
            </label>

            <button
              type="submit"
              disabled={Boolean(busyCategory)}
              className="w-full rounded-xl bg-accent-orange py-2.5 text-sm font-bold text-white hover:bg-accent-orange-hover transition cursor-pointer disabled:opacity-60"
            >
              {busyCategory ? "..." : isRtl ? "حفظ وإكمال النشاط" : "Save & Mark Completed"}
            </button>
          </form>
        </div>

        {/* Monthly Achievement Commitment Summary & 10-Tier Ranking System */}
        {data.monthlyCommitment && (
          <section
            aria-label={isRtl ? "محصلة الالتزام الشهري" : "Monthly commitment summary"}
            className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent-orange" aria-hidden="true" />
                  <h2 className="text-base font-extrabold text-dark-green">
                    {isRtl ? "محصلة التزامك الشهري" : "Monthly Commitment Summary"}
                  </h2>
                  <span dir="ltr" className="rounded-full bg-off-white border border-border-warm px-2 py-0.5 text-[11px] font-bold text-dark-green/75 tabular-nums">
                    {data.monthlyCommitment.monthKey}
                  </span>
                </div>
                <p className="text-xs text-dark-green/75">
                  {isRtl
                    ? "تُحسب يومياً من إنجازاتك (0% · 25% · 50% · 75% · 100%) عبر أيام الشهر المنقضية."
                    : "Aggregated from your daily achievements (0% · 25% · 50% · 75% · 100%) across elapsed days this month."}
                </p>
              </div>

              <div
                className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-extrabold ${data.monthlyCommitment.tier.accentClass}`}
              >
                <span className="text-base" aria-hidden="true">
                  {data.monthlyCommitment.tier.badge}
                </span>
                <div>
                  <p className="leading-tight">
                    {isRtl ? data.monthlyCommitment.tier.titleAr : data.monthlyCommitment.tier.titleEn}
                  </p>
                  <p dir="ltr" className="text-[10px] opacity-80 tabular-nums">
                    {data.monthlyCommitment.tier.minPct}%–{data.monthlyCommitment.tier.maxPct}%
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-4 items-center">
              <div className="rounded-2xl border border-border-warm bg-off-white p-4 text-center">
                <p className="text-[11px] font-bold text-dark-green/75">
                  {isRtl ? "نسبة الالتزام بالشهر" : "Monthly Commitment"}
                </p>
                <p dir="ltr" className="mt-1 text-3xl font-extrabold text-dark-green tabular-nums">
                  {data.monthlyCommitment.commitmentPct}%
                </p>
              </div>
              <div className="rounded-2xl border border-border-warm bg-off-white p-4 text-center">
                <p className="text-[11px] font-bold text-dark-green/75">
                  {isRtl ? "الأيام النشطة" : "Active Days"}
                </p>
                <p dir="ltr" className="mt-1 text-2xl font-extrabold text-primary-green tabular-nums">
                  {data.monthlyCommitment.activeDays} / {data.monthlyCommitment.elapsedDays}
                </p>
              </div>
              <div className="rounded-2xl border border-border-warm bg-off-white p-4 text-center">
                <p className="text-[11px] font-bold text-dark-green/75">
                  {isRtl ? "أيام التوهج الكامل 100%" : "Full 100% Days"}
                </p>
                <p dir="ltr" className="mt-1 text-2xl font-extrabold text-red-600 tabular-nums">
                  {data.monthlyCommitment.fullDays}
                </p>
              </div>
              <div className="rounded-2xl border border-border-warm bg-off-white p-4">
                <p className="text-xs font-bold text-dark-green leading-relaxed">
                  {isRtl
                    ? data.monthlyCommitment.tier.messageAr
                    : data.monthlyCommitment.tier.messageEn}
                </p>
              </div>
            </div>

            {/* 10-Tier Monthly Commitment Ladder (0% -> 100%) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-dark-green/75">
                <span>{isRtl ? "سلّم مستويات الالتزام (0% ← 100%)" : "Commitment Tier Ladder (0% → 100%)"}</span>
                <span dir="ltr" className="tabular-nums">
                  {isRtl ? `المستوى ${data.monthlyCommitment.tier.tierIndex + 1} / 10` : `Tier ${data.monthlyCommitment.tier.tierIndex + 1} / 10`}
                </span>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {MONTHLY_COMMITMENT_TIERS.map((tier) => {
                  const isCurrent = tier.tierIndex === data.monthlyCommitment!.tier.tierIndex;
                  const isPassed = tier.tierIndex < data.monthlyCommitment!.tier.tierIndex;
                  return (
                    <div
                      key={tier.tierIndex}
                      title={`${tier.minPct}%–${tier.maxPct}% · ${isRtl ? tier.titleAr : tier.titleEn}`}
                      className={`rounded-xl border px-1.5 py-2 text-center transition ${
                        isCurrent
                          ? "border-red-500 bg-gradient-to-b from-amber-50 to-red-50 ring-2 ring-accent-orange/60 font-extrabold text-dark-green"
                          : isPassed
                          ? "border-primary-green/40 bg-primary-green/10 text-dark-green font-bold"
                          : "border-border-warm bg-off-white/70 text-dark-green/80"
                      }`}
                    >
                      <div className="text-xs" aria-hidden="true">
                        {tier.badge}
                      </div>
                      <div dir="ltr" className="mt-0.5 text-[10px] tabular-nums">
                        {tier.minPct}%
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* 30-Day Activity History Calendar (Color-coded by Daily Flame Stage) */}
        <section
          aria-label={isRtl ? "سجل النشاط لآخر 30 يوماً" : "30-day activity history calendar"}
          className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary-green" aria-hidden="true" />
              <h2 className="text-sm font-extrabold text-dark-green">
                {isRtl ? "سجل الإنجاز اليومي (آخر 30 يوماً)" : "Daily Achievement History (Last 30 Days)"}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-semibold text-dark-green/80">
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-zinc-800" />
                0%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-yellow-400" />
                25%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-orange-500" />
                50%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-red-600" />
                75%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-gradient-to-tr from-red-600 via-orange-500 to-yellow-400" />
                100% 🔥
              </span>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
            {data.streak.calendarDays.map((day) => {
              const isSelected = day.date === data.date;
              const styleClass =
                day.completedCount >= 4
                  ? "border-red-600 bg-gradient-to-br from-red-600 via-orange-500 to-amber-400 text-white shadow-xs"
                  : day.completedCount === 3
                  ? "border-red-500 bg-red-600 text-white"
                  : day.completedCount === 2
                  ? "border-orange-400 bg-orange-500 text-white"
                  : day.completedCount === 1
                  ? "border-yellow-400 bg-yellow-300 text-zinc-900"
                  : "border-zinc-300 bg-zinc-900/10 text-zinc-800";

              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => loadActivities(day.date)}
                  aria-label={`${day.date}: ${day.completionPct}% (${day.completedCount}/${day.totalGoals})`}
                  className={`flex flex-col items-center justify-center rounded-xl border p-2 text-center transition cursor-pointer ${styleClass} ${
                    isSelected ? "ring-2 ring-dark-green ring-offset-1" : "hover:opacity-90"
                  }`}
                >
                  <span className="text-[10px] font-bold tabular-nums">
                    {day.date.slice(5)}
                  </span>
                  <span className="mt-0.5 text-xs font-extrabold tabular-nums">
                    {day.completionPct}%
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Daily & Weekly Challenges */}
        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-3xl border border-border-warm bg-white p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              <h2 className="text-sm font-extrabold text-dark-green">
                {isRtl ? "التحديات اليومية" : "Daily Challenges"}
              </h2>
            </div>
            <div className="space-y-3">
              {dailyChallenges.map((ch) => (
                <div key={ch.id} className="rounded-2xl border border-border-warm bg-off-white p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-dark-green">
                        {isRtl ? ch.titleAr : ch.titleEn}
                      </p>
                      <p className="text-[11px] text-dark-green/75 mt-0.5">
                        {isRtl ? ch.descriptionAr : ch.descriptionEn}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                        ch.completed
                          ? "bg-primary-green text-white"
                          : "bg-white border border-border-warm text-dark-green"
                      }`}
                    >
                      {ch.completed ? (isRtl ? "مكتمل ✓" : "Done ✓") : `${ch.pct}%`}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={isRtl ? ch.titleAr : ch.titleEn}
                    aria-valuenow={ch.pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full overflow-hidden rounded-full bg-white border border-border-warm"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        ch.completed ? "bg-primary-green" : "bg-accent-orange"
                      }`}
                      style={{ width: `${ch.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl border border-border-warm bg-white p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-primary-green" aria-hidden="true" />
              <h2 className="text-sm font-extrabold text-dark-green">
                {isRtl ? "التحديات الأسبوعية" : "Weekly Challenges"}
              </h2>
            </div>
            <div className="space-y-3">
              {weeklyChallenges.map((ch) => (
                <div key={ch.id} className="rounded-2xl border border-border-warm bg-off-white p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-dark-green">
                        {isRtl ? ch.titleAr : ch.titleEn}
                      </p>
                      <p className="text-[11px] text-dark-green/75 mt-0.5">
                        {isRtl ? ch.descriptionAr : ch.descriptionEn}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                        ch.completed
                          ? "bg-primary-green text-white"
                          : "bg-white border border-border-warm text-dark-green"
                      }`}
                    >
                      {ch.current}/{ch.target}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={isRtl ? ch.titleAr : ch.titleEn}
                    aria-valuenow={ch.pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full overflow-hidden rounded-full bg-white border border-border-warm"
                  >
                    <div
                      className="h-full rounded-full bg-primary-green transition-all duration-500"
                      style={{ width: `${ch.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Persistent Achievements Gallery */}
        <section
          aria-label={isRtl ? "الإنجازات والأوسمة" : "Achievements gallery"}
          className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-accent-orange" aria-hidden="true" />
            <h2 className="text-sm font-extrabold text-dark-green">
              {isRtl ? "الإنجازات والأوسمة" : "Achievements & Milestones"}
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.achievements.map((ach) => (
              <div
                key={ach.code}
                className={`rounded-2xl border p-4 space-y-1.5 ${
                  ach.unlocked
                    ? "border-primary-green/40 bg-primary-green/5"
                    : "border-border-warm bg-off-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-dark-green">
                    {isRtl ? ach.titleAr : ach.titleEn}
                  </h3>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      ach.unlocked
                        ? "bg-primary-green text-white"
                        : "bg-white border border-border-warm text-dark-green/80"
                    }`}
                  >
                    {ach.unlocked ? (isRtl ? "مفتوح ✓" : "Unlocked") : isRtl ? "مقفل" : "Locked"}
                  </span>
                </div>
                <p className="text-[11px] text-dark-green/80 leading-relaxed">
                  {isRtl ? ach.descriptionAr : ach.descriptionEn}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
