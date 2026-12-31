"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";
import { NotificationPreferencesCard } from "@/components/NotificationPreferencesCard";
import { calculateGoalComparison } from "@/lib/nutrition/calculator";
import {
  SPORTS_CATALOG,
  SPORT_IDS,
  type SportId,
  type PersonalizedFoodRecommendations,
} from "@/lib/nutrition/sports-engine";
import { Flame, ShieldAlert, Sparkles, Trophy, CheckCircle2, Info, Footprints } from "lucide-react";
import { localizeApiError } from "@/lib/i18n/error-messages";

type FoodCategoryKey = keyof PersonalizedFoodRecommendations["categories"];

const HEALTH_CONDITION_OPTIONS = [
  { id: "none", labelAr: "لا توجد حالة صحية", labelEn: "None" },
  { id: "diabetes", labelAr: "السكري / مقاومة الأنسولين", labelEn: "Diabetes / Blood Sugar" },
  { id: "hypertension", labelAr: "ارتفاع ضغط الدم", labelEn: "Hypertension (High BP)" },
  { id: "celiac_gluten", labelAr: "السيلياك / حساسية الغلوتين", labelEn: "Celiac / Gluten Free" },
  { id: "kidney", labelAr: "حالة في الكلى", labelEn: "Kidney Condition" },
  { id: "cholesterol", labelAr: "ارتفاع الكوليسترول", labelEn: "High Cholesterol" },
  { id: "lactose_allergy", labelAr: "حساسية لاكتوز / طعام", labelEn: "Lactose / Food Allergy" },
  { id: "pregnancy", labelAr: "حمل / رضاعة", labelEn: "Pregnancy / Breastfeeding" },
] as const;

const TIMEZONE_OPTIONS = [
  { value: "Asia/Beirut", labelEn: "Beirut (Asia/Beirut)", labelAr: "بيروت (Asia/Beirut)" },
  { value: "Asia/Jerusalem", labelEn: "Jerusalem / Palestine", labelAr: "القدس / فلسطين (Asia/Jerusalem)" },
  { value: "Asia/Amman", labelEn: "Amman (Asia/Amman)", labelAr: "عمّان (Asia/Amman)" },
  { value: "Asia/Riyadh", labelEn: "Riyadh (Asia/Riyadh)", labelAr: "الرياض (Asia/Riyadh)" },
  { value: "Asia/Dubai", labelEn: "Dubai (Asia/Dubai)", labelAr: "دبي (Asia/Dubai)" },
  { value: "Africa/Cairo", labelEn: "Cairo (Africa/Cairo)", labelAr: "القاهرة (Africa/Cairo)" },
  { value: "Europe/London", labelEn: "London (Europe/London)", labelAr: "لندن (Europe/London)" },
  { value: "Europe/Berlin", labelEn: "Berlin (Europe/Berlin)", labelAr: "برلين (Europe/Berlin)" },
  { value: "America/New_York", labelEn: "New York (America/New_York)", labelAr: "نيويورك (America/New_York)" },
  { value: "UTC", labelEn: "UTC", labelAr: "التوقيت العالمي (UTC)" },
];

function sanitizeIntInput(raw: string): string {
  const digitsOnly = raw.replace(/[^0-9]/g, "");
  if (digitsOnly === "") return "";
  return digitsOnly.replace(/^0+(?=\d)/, "");
}

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const parts = cleaned.split(".");
  const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
  if (normalized === "" || normalized.startsWith("0.")) return normalized;
  return normalized.replace(/^0+(?=\d)/, "");
}

export default function ProfilePage() {
  const { isRtl } = useLocale();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [age, setAge] = useState("24");
  const [sex, setSex] = useState("male");
  const [heightCm, setHeightCm] = useState("175");
  const [weightKg, setWeightKg] = useState("80");
  const [targetWeightKg, setTargetWeightKg] = useState<string>("");
  const [goal, setGoal] = useState("weight_loss");
  const [activityLevel, setActivityLevel] = useState("moderate");
  const [primarySport, setPrimarySport] = useState<SportId>("general_fitness");
  const [secondarySports, setSecondarySports] = useState<SportId[]>([]);
  const [trainingIntensity, setTrainingIntensity] = useState<"low" | "moderate" | "high">("moderate");
  const [exerciseFrequency, setExerciseFrequency] = useState("3");
  const [sleepHours, setSleepHours] = useState("7.5");
  const [timezone, setTimezone] = useState("Asia/Beirut");
  const [healthConditions, setHealthConditions] = useState<string[]>([]);
  const [dietaryNotes, setDietaryNotes] = useState("");

  const [recs, setRecs] = useState<PersonalizedFoodRecommendations | null>(null);
  const [recsLoading, setRecsLoading] = useState(false);
  const [activeCategory, setActiveCategory] = useState<FoodCategoryKey>("recommended");

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => {
        if (r.status === 401) {
          router.push("/sign-in");
          return null;
        }
        return r.json();
      })
      .then((d) => {
        if (d?.profile) {
          const p = d.profile;
          if (p.age) setAge(String(p.age));
          if (p.sex) setSex(p.sex);
          if (p.heightCm) setHeightCm(String(p.heightCm));
          if (p.weightKg) setWeightKg(String(p.weightKg));
          if (p.targetWeightKg) setTargetWeightKg(String(p.targetWeightKg));
          if (p.goal) setGoal(p.goal);
          if (p.activityLevel) setActivityLevel(p.activityLevel);
          if (p.primarySport && (SPORT_IDS as readonly string[]).includes(p.primarySport)) {
            setPrimarySport(p.primarySport as SportId);
          }
          if (Array.isArray(p.secondarySports)) {
            setSecondarySports(
              (p.secondarySports as string[]).filter((s): s is SportId =>
                (SPORT_IDS as readonly string[]).includes(s)
              )
            );
          }
          if (p.trainingIntensity === "low" || p.trainingIntensity === "moderate" || p.trainingIntensity === "high") {
            setTrainingIntensity(p.trainingIntensity);
          }
          if (typeof p.exerciseFrequency === "number") setExerciseFrequency(String(p.exerciseFrequency));
          if (p.sleepHours) setSleepHours(String(p.sleepHours));
          if (p.timezone) setTimezone(p.timezone);
          if (typeof p.dietaryPreferences === "string" && p.dietaryPreferences.trim()) {
            const rawPref = p.dietaryPreferences.trim();
            const match = rawPref.match(/^health:\[([^\]]*)\](?:\s*\|\s*(.*))?$/);
            if (match) {
              const ids = match[1]
                .split(",")
                .map((s: string) => s.trim())
                .filter(Boolean);
              setHealthConditions(ids);
              setDietaryNotes(match[2]?.trim() || "");
            } else {
              setDietaryNotes(rawPref);
            }
          }
        }
      })
      .catch(() => setErrorMsg(isRtl ? "تعذر تحميل الملف." : "Failed to load profile."))
      .finally(() => setLoading(false));
  }, [router, isRtl]);

  // Fetch database-grounded sport food recommendations whenever sport/goal/intensity changes
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    setRecsLoading(true);
    const params = new URLSearchParams({
      sport: primarySport,
      goal,
      intensity: trainingIntensity,
    });
    fetch(`/api/sports/recommendations?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.recommendations) {
          setRecs(d.recommendations);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRecsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [primarySport, goal, trainingIntensity, loading]);

  const goalComparison = useMemo(() => {
    const numAge = Number(age);
    const numHeight = Number(heightCm);
    const numWeight = Number(weightKg);
    const numFreq = Number(exerciseFrequency);
    return calculateGoalComparison({
      age: Number.isFinite(numAge) && numAge >= 12 && numAge <= 100 ? numAge : 24,
      sex,
      heightCm: Number.isFinite(numHeight) && numHeight >= 100 && numHeight <= 250 ? numHeight : 175,
      weightKg: Number.isFinite(numWeight) && numWeight >= 30 && numWeight <= 300 ? numWeight : 75,
      activityLevel,
      goal,
      primarySport,
      trainingIntensity,
      exerciseFrequency: Number.isFinite(numFreq) && numFreq >= 0 && numFreq <= 14 ? numFreq : 3,
    });
  }, [age, sex, heightCm, weightKg, activityLevel, goal, primarySport, trainingIntensity, exerciseFrequency]);

  const liveTargets = goalComparison.adjusted;

  function toggleHealthCondition(id: string) {
    if (id === "none") {
      setHealthConditions([]);
      return;
    }
    setHealthConditions((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSecondarySport(id: SportId) {
    if (id === primarySport) return;
    setSecondarySports((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg(false);
    setErrorMsg(null);

    const parsedAge = Number(age);
    const parsedHeight = Number(heightCm);
    const parsedWeight = Number(weightKg);
    const parsedTargetWeight = targetWeightKg.trim() ? Number(targetWeightKg) : null;
    const parsedSleep = sleepHours.trim() ? Number(sleepHours) : null;
    const parsedFreq = exerciseFrequency.trim() ? Number(exerciseFrequency) : 0;

    if (!age.trim() || !Number.isInteger(parsedAge) || parsedAge < 12 || parsedAge > 100) {
      setErrorMsg(isRtl ? "يرجى إدخال عمر صحيح بين 12 و 100." : "Please enter a valid age between 12 and 100.");
      return;
    }
    if (!heightCm.trim() || !Number.isFinite(parsedHeight) || parsedHeight < 100 || parsedHeight > 250) {
      setErrorMsg(isRtl ? "يرجى إدخال طول صحيح بين 100 و 250 سم." : "Please enter a valid height between 100 and 250 cm.");
      return;
    }
    if (!weightKg.trim() || !Number.isFinite(parsedWeight) || parsedWeight < 30 || parsedWeight > 300) {
      setErrorMsg(isRtl ? "يرجى إدخال وزن صحيح بين 30 و 300 كغ." : "Please enter a valid weight between 30 and 300 kg.");
      return;
    }
    if (
      parsedTargetWeight !== null &&
      (!Number.isFinite(parsedTargetWeight) || parsedTargetWeight < 30 || parsedTargetWeight > 300)
    ) {
      setErrorMsg(
        isRtl
          ? "يرجى إدخال وزن مستهدف صحيح بين 30 و 300 كغ (أو تركه فارغاً)."
          : "Please enter a valid target weight between 30 and 300 kg (or leave blank)."
      );
      return;
    }
    if (
      parsedSleep !== null &&
      (!Number.isFinite(parsedSleep) || parsedSleep < 2 || parsedSleep > 16)
    ) {
      setErrorMsg(
        isRtl
          ? "يرجى إدخال ساعات نوم صحيحة بين 2 و 16 ساعة."
          : "Please enter valid sleep hours between 2 and 16."
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          age: parsedAge,
          sex,
          heightCm: parsedHeight,
          weightKg: parsedWeight,
          targetWeightKg: parsedTargetWeight,
          goal,
          activityLevel,
          primarySport,
          secondarySports: secondarySports.filter((s) => s !== primarySport),
          trainingIntensity,
          exerciseFrequency: Number.isFinite(parsedFreq) ? Math.min(14, Math.max(0, Math.round(parsedFreq))) : 0,
          sleepHours: parsedSleep,
          timezone,
          dietaryPreferences:
            healthConditions.length > 0 || dietaryNotes.trim()
              ? `health:[${healthConditions.join(",")}]${dietaryNotes.trim() ? ` | ${dietaryNotes.trim()}` : ""}`.slice(0, 300)
              : null,
          customCalorieTarget: null,
        }),
      });
      if (res.ok) {
        setSavedMsg(true);
      } else {
        const d = await res.json().catch(() => ({}));
        setErrorMsg(
          localizeApiError(
            d.errorCode,
            d.error,
            isRtl,
            "تعذر حفظ التعديلات حالياً. يرجى المحاولة مرة أخرى.",
            "Failed to save profile."
          )
        );
      }
    } catch {
      setErrorMsg(isRtl ? "تعذر الاتصال بالخادم." : "Network error while saving.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount() {
    if (
      !confirm(
        isRtl
          ? "هل أنت متأكد من حذف حسابك وجميع بياناتك نهائياً؟"
          : "Permanently delete your account and all data?"
      )
    ) {
      return;
    }
    setErrorMsg(null);
    try {
      const res = await fetch("/api/profile", { method: "DELETE" });
      if (res.ok) {
        router.push("/");
        router.refresh();
      } else {
        const d = await res.json().catch(() => ({}));
        setErrorMsg(
          localizeApiError(
            d.errorCode,
            d.error,
            isRtl,
            "تعذر حذف الحساب حالياً. يرجى المحاولة مرة أخرى.",
            "Failed to delete account."
          )
        );
      }
    } catch {
      setErrorMsg(isRtl ? "تعذر الاتصال بالخادم لحذف الحساب." : "Network error while deleting account.");
    }
  }

  const categoryTabs: { key: FoodCategoryKey; labelAr: string; labelEn: string }[] = [
    { key: "recommended", labelAr: "أطعمة موصى بها", labelEn: "Recommended" },
    { key: "alternatives", labelAr: "بدائل مناسبة", labelEn: "Alternatives" },
    { key: "pre_workout", labelAr: "قبل التمرين", labelEn: "Pre-Workout" },
    { key: "post_workout", labelAr: "بعد التمرين", labelEn: "Post-Workout" },
    { key: "recovery", labelAr: "الاستشفاء", labelEn: "Recovery" },
    { key: "limit_context", labelAr: "تُنظَّم حسب السياق", labelEn: "Context-Aware Limits" },
  ];

  if (loading) {
    return (
      <div className="min-h-screen bg-off-white" aria-busy="true" aria-label="Loading profile">
        <div className="border-b border-border-warm bg-white px-4 py-3.5">
          <div className="mx-auto flex max-w-4xl items-center justify-between">
            <div className="h-7 w-44 rounded-xl bg-border-warm/60 animate-pulse" />
            <div className="h-6 w-28 rounded-lg bg-border-warm/60 animate-pulse" />
          </div>
        </div>
        <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
          <div className="h-56 rounded-3xl border border-border-warm bg-white animate-pulse" />
          <div className="h-80 rounded-3xl border border-border-warm bg-white animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-off-white">
      <header className="border-b border-border-warm bg-white px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <h1 className="text-base font-extrabold">
              {isRtl ? "ملفي الغذائي والرياضي" : "Sports & Nutrition Profile"}
            </h1>
          </Link>
          <div className="flex items-center gap-4 text-xs font-bold">
            <Link href="/activity" className="inline-flex items-center gap-1 text-accent-orange-hover hover:underline">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              {isRtl ? "النشاط والسلسلة" : "Activity & Streak"}
            </Link>
            <Link href="/" className="text-primary-green hover:underline">
              {isRtl ? "العودة للمحادثة" : "Back to Chat"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:py-8 space-y-6">
        {/* Live Personalized Nutrition Target Preview */}
        <section
          aria-label={isRtl ? "أهدافك اليومية المحسوبة" : "Dynamic daily nutrition targets"}
          className="rounded-3xl border border-primary-green/25 bg-white p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary-green" aria-hidden="true" />
              <h2 className="text-sm font-extrabold text-dark-green">
                {isRtl
                  ? "احتياجك اليومي محسوب تلقائياً بواسطة ميزانك حسب بياناتك ورياضتك"
                  : "Auto-Calculated by Mizanak from Your Metrics & Sport"}
              </h2>
            </div>
            <span dir="ltr" className="inline-block rounded-full bg-off-white border border-border-warm px-3 py-1 text-[11px] font-bold text-dark-green/80 tabular-nums">
              BMR {liveTargets.bmr} · TDEE {liveTargets.tdee} kcal
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-border-warm bg-off-white p-3 text-center">
              <p className="text-[11px] font-bold text-dark-green/75">{isRtl ? "السعرات اليومية" : "Daily Calories"}</p>
              <p className="mt-1 text-xl font-extrabold text-dark-green tabular-nums">{liveTargets.dailyCalorieTarget}</p>
              <p dir="ltr" className="text-[11px] font-semibold text-primary-green">kcal</p>
            </div>
            <div className="rounded-2xl border border-border-warm bg-off-white p-3 text-center">
              <p className="text-[11px] font-bold text-dark-green/75">{isRtl ? "البروتين" : "Protein"}</p>
              <p dir="ltr" className="mt-1 text-xl font-extrabold text-primary-green tabular-nums">{liveTargets.dailyProteinTarget}g</p>
              <p dir="ltr" className="text-[11px] font-semibold text-dark-green/80 tabular-nums">
                {liveTargets.dailyProteinTarget * 4} kcal
              </p>
            </div>
            <div className="rounded-2xl border border-border-warm bg-off-white p-3 text-center">
              <p className="text-[11px] font-bold text-dark-green/80">{isRtl ? "الكربوهيدرات" : "Carbs"}</p>
              <p dir="ltr" className="mt-1 text-xl font-extrabold text-accent-orange tabular-nums">{liveTargets.dailyCarbsTarget}g</p>
              <p dir="ltr" className="text-[11px] font-semibold text-dark-green/80 tabular-nums">
                {liveTargets.dailyCarbsTarget * 4} kcal
              </p>
            </div>
            <div className="rounded-2xl border border-border-warm bg-off-white p-3 text-center">
              <p className="text-[11px] font-bold text-dark-green/80">{isRtl ? "الدهون" : "Fat"}</p>
              <p dir="ltr" className="mt-1 text-xl font-extrabold text-dark-green tabular-nums">{liveTargets.dailyFatTarget}g</p>
              <p dir="ltr" className="text-[11px] font-semibold text-dark-green/80 tabular-nums">
                {liveTargets.dailyFatTarget * 9} kcal
              </p>
            </div>
          </div>

          {/* Baseline (No Goal / Maintenance) vs Goal-Adjusted Comparison */}
          <div className="mt-4 rounded-2xl border border-border-warm bg-off-white/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-dark-green">
                {isRtl
                  ? `الفرق بين احتياجك الطبيعي وهدفك (${goalComparison.goalLabelAr})`
                  : `Baseline Maintenance vs. Your Goal (${goalComparison.goalLabelEn})`}
              </p>
              {goalComparison.calorieDelta !== 0 && (
                <span
                  dir="ltr"
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                    goalComparison.calorieDelta < 0
                      ? "bg-orange-100 text-accent-orange-hover"
                      : "bg-emerald-100 text-primary-green"
                  }`}
                >
                  {goalComparison.calorieDelta > 0 ? `+${goalComparison.calorieDelta}` : goalComparison.calorieDelta} kcal
                </span>
              )}
            </div>
            <p className="text-xs text-dark-green/85 leading-relaxed">
              {isRtl ? goalComparison.explanationAr : goalComparison.explanationEn}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              {[
                {
                  label: isRtl ? "فرق السعرات" : "Calories Δ",
                  delta: goalComparison.calorieDelta,
                  unit: "kcal",
                },
                {
                  label: isRtl ? "فرق البروتين" : "Protein Δ",
                  delta: goalComparison.proteinDelta,
                  unit: "g",
                },
                {
                  label: isRtl ? "فرق الكارب" : "Carbs Δ",
                  delta: goalComparison.carbsDelta,
                  unit: "g",
                },
                {
                  label: isRtl ? "فرق الدهون" : "Fat Δ",
                  delta: goalComparison.fatDelta,
                  unit: "g",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-border-warm bg-white px-2.5 py-2 text-center"
                >
                  <p className="text-[10px] font-bold text-dark-green/75">{item.label}</p>
                  <p
                    dir="ltr"
                    className={`mt-0.5 text-xs font-extrabold tabular-nums ${
                      item.delta > 0
                        ? "text-primary-green"
                        : item.delta < 0
                        ? "text-accent-orange-hover"
                        : "text-dark-green/80"
                    }`}
                  >
                    {item.delta > 0 ? `+${item.delta}` : item.delta} {item.unit}
                  </p>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-border-warm bg-white px-3 py-2">
                <p className="font-bold text-dark-green/75 mb-1">
                  {isRtl ? "احتياجك الطبيعي (بدون هدف — ثبات)" : "Natural Baseline (Maintenance)"}
                </p>
                <p dir="ltr" className="font-extrabold text-dark-green tabular-nums">
                  {goalComparison.baseline.dailyCalorieTarget} kcal · P {goalComparison.baseline.dailyProteinTarget}g · C {goalComparison.baseline.dailyCarbsTarget}g · F {goalComparison.baseline.dailyFatTarget}g
                </p>
              </div>
              <div className="rounded-xl border border-primary-green/35 bg-emerald-50/50 px-3 py-2">
                <p className="font-bold text-primary-green mb-1">
                  {isRtl ? `المخصّص لهدفك (${goalComparison.goalLabelAr})` : `Target for ${goalComparison.goalLabelEn}`}
                </p>
                <p dir="ltr" className="font-extrabold text-dark-green tabular-nums">
                  {goalComparison.adjusted.dailyCalorieTarget} kcal · P {goalComparison.adjusted.dailyProteinTarget}g · C {goalComparison.adjusted.dailyCarbsTarget}g · F {goalComparison.adjusted.dailyFatTarget}g
                </p>
              </div>
            </div>
          </div>

          {/* Dedicated "Your Movement" Box tailored to Goal + Activity Level */}
          <div className="mt-3 rounded-2xl border border-primary-green/25 bg-emerald-50/40 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Footprints className="h-4 w-4 text-primary-green" aria-hidden="true" />
                <h3 className="text-xs font-extrabold text-dark-green">
                  {isRtl ? "حركتك اليومية المقترحة" : "Your Daily Movement Plan"}
                </h3>
              </div>
              <span className="rounded-full bg-white border border-border-warm px-2.5 py-0.5 text-[10.5px] font-bold text-dark-green/80">
                {isRtl
                  ? goalComparison.movementPlan.activityLevelLabelAr
                  : goalComparison.movementPlan.activityLevelLabelEn}
              </span>
            </div>
            <p className="text-xs text-dark-green/85 leading-relaxed">
              {isRtl ? goalComparison.movementPlan.detailAr : goalComparison.movementPlan.detailEn}
            </p>
            <div className="grid grid-cols-3 gap-2 text-center pt-0.5">
              <div className="rounded-xl border border-border-warm bg-white px-2 py-1.5">
                <p className="text-[10px] font-semibold text-dark-green/75">{isRtl ? "خطوات يومية" : "Daily Steps"}</p>
                <p dir="ltr" className="text-xs font-extrabold text-dark-green tabular-nums">
                  {goalComparison.movementPlan.dailyStepsTarget}
                </p>
              </div>
              <div className="rounded-xl border border-border-warm bg-white px-2 py-1.5">
                <p className="text-[10px] font-semibold text-dark-green/75">{isRtl ? "كارديو / أسبوع" : "Cardio / wk"}</p>
                <p dir="ltr" className="text-xs font-extrabold text-primary-green tabular-nums">
                  {goalComparison.movementPlan.weeklyCardioMinutes} {isRtl ? "د" : "min"}
                </p>
              </div>
              <div className="rounded-xl border border-border-warm bg-white px-2 py-1.5">
                <p className="text-[10px] font-semibold text-dark-green/75">{isRtl ? "مقاومة / أسبوع" : "Strength / wk"}</p>
                <p dir="ltr" className="text-xs font-extrabold text-accent-orange-hover tabular-nums">
                  {goalComparison.movementPlan.weeklyStrengthSessions}x
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Profile & Sports Form */}
        <form onSubmit={handleSave} className="rounded-3xl border border-border-warm bg-white p-6 space-y-6">
          <div>
            <h2 className="text-sm font-extrabold text-dark-green mb-4">
              {isRtl ? "البيانات الشخصية والأهداف" : "Body Metrics & Nutrition Goal"}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="profile-age" className="block text-xs font-bold mb-1">
                  {isRtl ? "العمر" : "Age"}
                </label>
                <input
                  id="profile-age"
                  type="text"
                  inputMode="numeric"
                  placeholder="18"
                  value={age}
                  onChange={(e) => setAge(sanitizeIntInput(e.target.value))}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="profile-sex" className="block text-xs font-bold mb-1">
                  {isRtl ? "الجنس" : "Sex"}
                </label>
                <select
                  id="profile-sex"
                  value={sex}
                  onChange={(e) => setSex(e.target.value)}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm"
                >
                  <option value="male">{isRtl ? "ذكر" : "Male"}</option>
                  <option value="female">{isRtl ? "أنثى" : "Female"}</option>
                </select>
              </div>
              <div>
                <label htmlFor="profile-height" className="block text-xs font-bold mb-1">
                  {isRtl ? "الطول (سم)" : "Height (cm)"}
                </label>
                <input
                  id="profile-height"
                  type="text"
                  inputMode="decimal"
                  placeholder="175"
                  value={heightCm}
                  onChange={(e) => setHeightCm(sanitizeDecimalInput(e.target.value))}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="profile-weight" className="block text-xs font-bold mb-1">
                  {isRtl ? "الوزن الحالي (كغ)" : "Current Weight (kg)"}
                </label>
                <input
                  id="profile-weight"
                  type="text"
                  inputMode="decimal"
                  placeholder="80"
                  value={weightKg}
                  onChange={(e) => setWeightKg(sanitizeDecimalInput(e.target.value))}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="profile-target-weight" className="block text-xs font-bold mb-1">
                  {isRtl ? "الوزن المستهدف (كغ - اختياري)" : "Target Weight (kg, optional)"}
                </label>
                <input
                  id="profile-target-weight"
                  type="text"
                  inputMode="decimal"
                  placeholder={isRtl ? "مثال: 74" : "e.g. 74"}
                  value={targetWeightKg}
                  onChange={(e) => setTargetWeightKg(sanitizeDecimalInput(e.target.value))}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="profile-goal" className="block text-xs font-bold mb-1">
                  {isRtl ? "الهدف" : "Fitness Goal"}
                </label>
                <select
                  id="profile-goal"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm"
                >
                  <option value="weight_loss">{isRtl ? "خسارة الدهون والوزن" : "Fat Loss"}</option>
                  <option value="maintain">{isRtl ? "ثبات الوزن" : "Maintenance"}</option>
                  <option value="muscle_gain">{isRtl ? "بناء العضل" : "Muscle Gain"}</option>
                  <option value="performance">{isRtl ? "الأداء الرياضي" : "Athletic Performance"}</option>
                  <option value="healthy_eating">{isRtl ? "تغذية صحية متوازنة" : "Healthy Eating"}</option>
                </select>
              </div>
              <div>
                <label htmlFor="profile-activity" className="block text-xs font-bold mb-1">
                  {isRtl ? "مستوى النشاط العام" : "Activity Level"}
                </label>
                <select
                  id="profile-activity"
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value)}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm"
                >
                  <option value="sedentary">{isRtl ? "خامل" : "Sedentary"}</option>
                  <option value="light">{isRtl ? "خفيف" : "Light"}</option>
                  <option value="moderate">{isRtl ? "متوسط" : "Moderate"}</option>
                  <option value="active">{isRtl ? "نشيط" : "Active"}</option>
                  <option value="very_active">{isRtl ? "نشيط جداً" : "Very Active"}</option>
                </select>
              </div>
              <div>
                <label htmlFor="profile-sleep" className="block text-xs font-bold mb-1">
                  {isRtl ? "ساعات النوم اليومية" : "Sleep Hours"}
                </label>
                <input
                  id="profile-sleep"
                  type="text"
                  inputMode="decimal"
                  placeholder="7.5"
                  value={sleepHours}
                  onChange={(e) => setSleepHours(sanitizeDecimalInput(e.target.value))}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="flex flex-col justify-center rounded-xl border border-primary-green/25 bg-primary-green/5 px-3.5 py-2.5">
                <span className="text-[11px] font-bold text-primary-green">
                  {isRtl ? "السعرات والماكروز التلقائية" : "Smart Auto Calories"}
                </span>
                <span dir="ltr" className="mt-0.5 inline-block text-start text-xs font-extrabold text-dark-green tabular-nums">
                  {liveTargets.dailyCalorieTarget} kcal · P {liveTargets.dailyProteinTarget}g · C{" "}
                  {liveTargets.dailyCarbsTarget}g · F {liveTargets.dailyFatTarget}g
                </span>
              </div>
            </div>
          </div>

          {/* Health Conditions & Allergies Section (Medically-Aware Nutrition Adaptation) */}
          <div className="border-t border-border-warm pt-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              <h2 className="text-sm font-extrabold text-dark-green">
                {isRtl ? "الحالة الصحية والأمراض المزمنة (اختياري)" : "Health Conditions & Allergies (Optional)"}
              </h2>
            </div>
            <p className="text-xs text-dark-green/75">
              {isRtl
                ? "أخبرنا إذا كان لديك أي مرض مزمن أو حساسية طعام حتى يضبط لك ميزانك النظام الغذائي والبدائل بأمان."
                : "Let us know if you have any medical condition or food allergy so Mizanak safely adapts your meal plans."}
            </p>
            <div className="flex flex-wrap gap-2">
              {HEALTH_CONDITION_OPTIONS.map((opt) => {
                const selected =
                  opt.id === "none"
                    ? healthConditions.length === 0
                    : healthConditions.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleHealthCondition(opt.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                      selected
                        ? "border-primary-green bg-primary-green text-white shadow-xs"
                        : "border-border-warm bg-off-white text-dark-green hover:bg-white"
                    }`}
                  >
                    {isRtl ? opt.labelAr : opt.labelEn}
                  </button>
                );
              })}
            </div>
            <div>
              <label htmlFor="profile-diet-notes" className="block text-xs font-bold mb-1">
                {isRtl ? "ملاحظات صحية أو حساسيات إضافية (اختياري)" : "Additional health or allergy notes (optional)"}
              </label>
              <input
                id="profile-diet-notes"
                type="text"
                maxLength={180}
                placeholder={isRtl ? "مثلاً: حساسية مكسرات، نباتي، ميزانية اقتصادية..." : "e.g., peanut allergy, vegetarian, budget-friendly..."}
                value={dietaryNotes}
                onChange={(e) => setDietaryNotes(e.target.value)}
                className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs text-dark-green"
              />
            </div>
          </div>

          {/* Personalized Sports Profile Section */}
          <div className="border-t border-border-warm pt-5 space-y-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              <h2 className="text-sm font-extrabold text-dark-green">
                {isRtl ? "الملف الرياضي والتدريب" : "Personalized Sports Profile"}
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label htmlFor="profile-primary-sport" className="block text-xs font-bold mb-1">
                  {isRtl ? "الرياضة الأساسية" : "Primary Sport"}
                </label>
                <select
                  id="profile-primary-sport"
                  value={primarySport}
                  onChange={(e) => {
                    const next = e.target.value as SportId;
                    setPrimarySport(next);
                    setSecondarySports((prev) => prev.filter((s) => s !== next));
                  }}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm font-semibold"
                >
                  {SPORT_IDS.map((id) => {
                    const s = SPORTS_CATALOG[id];
                    return (
                      <option key={id} value={id}>
                        {isRtl ? s.nameAr : s.nameEn}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label htmlFor="profile-training-intensity" className="block text-xs font-bold mb-1">
                  {isRtl ? "شدة التدريب" : "Training Intensity"}
                </label>
                <select
                  id="profile-training-intensity"
                  value={trainingIntensity}
                  onChange={(e) => setTrainingIntensity(e.target.value as "low" | "moderate" | "high")}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm"
                >
                  <option value="low">{isRtl ? "خفيفة" : "Low"}</option>
                  <option value="moderate">{isRtl ? "متوسطة" : "Moderate"}</option>
                  <option value="high">{isRtl ? "عالية" : "High"}</option>
                </select>
              </div>

              <div>
                <label htmlFor="profile-exercise-frequency" className="block text-xs font-bold mb-1">
                  {isRtl ? "عدد الحصص أسبوعياً" : "Sessions / Week"}
                </label>
                <input
                  id="profile-exercise-frequency"
                  type="text"
                  inputMode="numeric"
                  placeholder="3"
                  value={exerciseFrequency}
                  onChange={(e) => setExerciseFrequency(sanitizeIntInput(e.target.value))}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            {/* Optional Secondary Sports */}
            <div>
              <p className="text-xs font-bold text-dark-green mb-2">
                {isRtl ? "رياضات إضافية (اختياري، حتى 5)" : "Additional Sports (optional, up to 5)"}
              </p>
              <div className="flex flex-wrap gap-2">
                {SPORT_IDS.filter((id) => id !== primarySport).map((id) => {
                  const s = SPORTS_CATALOG[id];
                  const selected = secondarySports.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleSecondarySport(id)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                        selected
                          ? "border-primary-green bg-primary-green text-white"
                          : "border-border-warm bg-off-white text-dark-green/80 hover:border-primary-green/50"
                      }`}
                    >
                      {isRtl ? s.nameAr : s.nameEn}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="max-w-sm">
              <label htmlFor="profile-timezone" className="block text-xs font-bold mb-1">
                {isRtl ? "المنطقة الزمنية (لحساب السلسلة اليومية بدقة)" : "Timezone (for accurate daily streak reset)"}
              </label>
              <select
                id="profile-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm"
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {isRtl ? tz.labelAr : tz.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-bold text-red-700">
              {errorMsg}
            </p>
          )}
          {savedMsg && (
            <p role="status" className="text-xs font-bold text-primary-green">
              {isRtl
                ? "تم حفظ ملفك الرياضي وتحديث أهدافك اليومية بنجاح!"
                : "Sports profile saved and dynamic daily targets updated!"}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-accent-orange px-6 py-2.5 text-sm font-bold text-white hover:bg-accent-orange-hover cursor-pointer disabled:opacity-60"
          >
            {saving ? "..." : isRtl ? "حفظ التعديلات وتحديث الأهداف" : "Save Profile & Update Targets"}
          </button>
        </form>

        {/* Personalized Sport Nutrition & 6-Category Food Recommendations */}
        {recs && (
          <section
            aria-label={isRtl ? "توصيات التغذية الرياضية والأطعمة" : "Sport-specific nutrition and food recommendations"}
            className="rounded-3xl border border-border-warm bg-white p-6 space-y-5"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-dark-green">
                  {isRtl
                    ? `توصيات التغذية لرياضة: ${recs.sport.nameAr}`
                    : `Nutrition Guide for ${recs.sport.nameEn}`}
                </h2>
                {recsLoading && (
                  <span className="text-xs font-semibold text-primary-green">
                    {isRtl ? "جاري التحديث..." : "Updating..."}
                  </span>
                )}
              </div>
              <p className="text-sm text-dark-green/85 leading-relaxed">
                {isRtl ? recs.sport.summaryAr : recs.sport.summaryEn}
              </p>

              <ul className="grid gap-2 sm:grid-cols-3 pt-1">
                {(isRtl ? recs.sport.highlightsAr : recs.sport.highlightsEn).map((h, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 rounded-2xl border border-border-warm bg-off-white p-3 text-xs text-dark-green/90 leading-relaxed"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary-green mt-0.5" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>

              {(recs.sport.safetyNoteAr || recs.sport.safetyNoteEn) && (
                <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                  <span>{isRtl ? recs.sport.safetyNoteAr : recs.sport.safetyNoteEn}</span>
                </div>
              )}
            </div>

            {/* 6 Food Recommendation Categories */}
            <div className="space-y-4">
              <div
                role="tablist"
                aria-label={isRtl ? "تصنيفات الأطعمة المخصصة" : "Personalized food categories"}
                className="flex flex-wrap gap-2"
              >
                {categoryTabs.map((tab) => {
                  const selected = activeCategory === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveCategory(tab.key)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                        selected
                          ? "bg-dark-green text-white"
                          : "border border-border-warm bg-off-white text-dark-green hover:border-primary-green/50"
                      }`}
                    >
                      {isRtl ? tab.labelAr : tab.labelEn} ({recs.categories[tab.key].length})
                    </button>
                  );
                })}
              </div>

              <div role="tabpanel" className="grid gap-3 sm:grid-cols-2">
                {recs.categories[activeCategory].map((item) => (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-border-warm bg-off-white p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-dark-green">
                          {isRtl ? item.nameAr || item.nameEn : item.nameEn}
                        </h3>
                        {isRtl && item.nameAr && item.nameEn && (
                          <p className="text-[11px] text-dark-green/80">{item.nameEn}</p>
                        )}
                      </div>
                      <span dir="ltr" className="shrink-0 rounded-full bg-white border border-border-warm px-2.5 py-0.5 text-[11px] font-bold text-primary-green tabular-nums">
                        {item.calories} kcal / 100g
                      </span>
                    </div>

                    <p dir="ltr" className="text-start text-[11px] font-bold text-dark-green/80 tabular-nums">
                      P {item.protein}g · C {item.carbs}g · F {item.fat}g
                      {item.fiber !== null ? ` · Fiber ${item.fiber}g` : ""}
                      {item.isEstimated
                        ? isRtl
                          ? " · تقدير قاعدة البيانات"
                          : " · DB Estimate"
                        : isRtl
                        ? " · موثّق"
                        : " · Verified"}
                    </p>

                    <p className="text-xs text-dark-green/85 leading-relaxed">
                      {isRtl ? item.reasonAr : item.reasonEn}
                    </p>
                    <p className="text-[11px] font-bold text-accent-orange-hover">
                      {isRtl ? `التوقيت المقترح: ${item.timingAr}` : `Suggested timing: ${item.timingEn}`}
                    </p>
                  </article>
                ))}
              </div>

              <p className="flex items-start gap-2 text-xs text-dark-green/75">
                <Info className="h-4 w-4 shrink-0 text-primary-green mt-0.5" aria-hidden="true" />
                <span>{isRtl ? recs.contextDisclaimerAr : recs.contextDisclaimerEn}</span>
              </p>
            </div>
          </section>
        )}

        <NotificationPreferencesCard isRtl={isRtl} locale={isRtl ? "ar" : "en"} />

        <div className="rounded-3xl border border-red-200 bg-white p-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-red-800">
              {isRtl ? "حذف الحساب والبيانات" : "Delete Account & Data"}
            </h2>
            <p className="text-xs text-dark-green/75">
              {isRtl
                ? "يحذف جميع محادثاتك ووجباتك وملفك نهائياً."
                : "Permanently deletes all your meals, chats, and profile."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDeleteAccount}
            className="rounded-xl bg-red-700 px-4 py-2 text-xs font-bold text-white hover:bg-red-800 cursor-pointer"
          >
            {isRtl ? "حذف نهائي" : "Delete"}
          </button>
        </div>
      </main>
    </div>
  );
}
