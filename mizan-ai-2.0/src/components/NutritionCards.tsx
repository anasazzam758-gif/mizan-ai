"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Flame, Activity, AlertTriangle, Database, Utensils, HelpCircle, Bookmark, BookmarkCheck, SlidersHorizontal } from "lucide-react";
import { localizeApiError } from "@/lib/i18n/error-messages";

export interface StructuredCardData {
  type:
    | "meal_confirmation"
    | "multi_meal_confirmation"
    | "food_info"
    | "food_confirmation"
    | "food_investigation"
    | "usual_meal_recall"
    | "activity_estimate"
    | "daily_summary"
    | "nutrition_brief"
    | "none";
  data?: Record<string, unknown>;
}

interface Props {
  card: StructuredCardData;
  messageId: string;
  isRtl: boolean;
  isAuthenticated: boolean;
  onMealLogged: () => void;
  onRequireAuth: () => void;
  onQuickReply?: (text: string) => void;
}

export function NutritionCard({
  card,
  messageId,
  isRtl,
  isAuthenticated,
  onMealLogged,
  onRequireAuth,
  onQuickReply,
}: Props) {
  const [logging, setLogging] = useState(false);
  const [logged, setLogged] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [confirmChoiceSent, setConfirmChoiceSent] = useState(false);
  const [savingUsual, setSavingUsual] = useState(false);
  const [savedAsUsual, setSavedAsUsual] = useState(false);
  const [usualError, setUsualError] = useState<string | null>(null);
  const [mealType, setMealType] = useState<string>(String(card.data?.mealType || "lunch"));
  const [gramsInput, setGramsInput] = useState<string>(String(Number(card.data?.quantityGrams || 100)));

  // Synchronous double-click locks so rapid taps never send duplicate DB inserts
  const loggingRef = useRef(false);
  const savingUsualRef = useRef(false);
  const confirmChoiceRef = useRef(false);

  if (!card || card.type === "none" || !card.data) return null;

  if (card.type === "nutrition_brief") {
    const title = String(card.data.title || (isRtl ? "بروتوكول د. ميزانك الغذائي" : "Dr. Mizanak Nutrition Brief"));
    const badge = String(card.data.badge || (isRtl ? "🩺 إرشاد متخصص" : "🩺 Specialist Brief"));
    const macroSplit =
      card.data.macroSplit && typeof card.data.macroSplit === "object"
        ? (card.data.macroSplit as {
            calories?: number;
            proteinGrams?: number;
            carbsGrams?: number;
            fatGrams?: number;
            proteinPct?: number;
            carbsPct?: number;
            fatPct?: number;
          })
        : null;
    const timeline = Array.isArray(card.data.timeline)
      ? (card.data.timeline as Array<{
          icon?: string;
          label: string;
          detail: string;
          highlight?: string | null;
        }>)
      : [];
    const proTip = typeof card.data.proTip === "string" && card.data.proTip.trim() ? card.data.proTip.trim() : null;
    const quickFollowUps = Array.isArray(card.data.quickFollowUps)
      ? (card.data.quickFollowUps as string[]).filter((s) => typeof s === "string" && s.trim().length > 0).slice(0, 3)
      : [];

    const pPct = Math.min(80, Math.max(0, Number(macroSplit?.proteinPct ?? 30)));
    const cPct = Math.min(80, Math.max(0, Number(macroSplit?.carbsPct ?? 45)));
    const fPct = Math.min(80, Math.max(0, Number(macroSplit?.fatPct ?? 25)));
    const totalPct = Math.max(1, pPct + cPct + fPct);

    return (
      <div className="mt-3 rounded-2xl border border-primary-green/30 bg-gradient-to-br from-off-white via-white to-emerald-50/40 p-3.5 space-y-3 shadow-[0_4px_16px_-10px_rgba(15,61,38,0.18)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-dark-green">{title}</span>
          <span className="rounded-full bg-primary-green/10 border border-primary-green/25 px-2.5 py-0.5 text-[10.5px] font-extrabold text-primary-green">
            {badge}
          </span>
        </div>

        {/* Visual Macro Split Progress Bar */}
        {macroSplit && (
          <div className="rounded-xl border border-border-warm bg-white p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold">
              <span className="text-dark-green">
                {isRtl ? "توزيع الطاقة والماكروز المقترح" : "Recommended Energy & Macro Split"}
              </span>
              {macroSplit.calories ? (
                <span dir="ltr" className="text-accent-orange-hover font-extrabold tabular-nums">
                  {Math.round(macroSplit.calories)} kcal
                </span>
              ) : null}
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-off-white border border-border-warm" aria-hidden="true">
              <div style={{ width: `${(pPct / totalPct) * 100}%` }} className="bg-[#0D9488]" />
              <div style={{ width: `${(cPct / totalPct) * 100}%` }} className="bg-[#EA580C]" />
              <div style={{ width: `${(fPct / totalPct) * 100}%` }} className="bg-[#0F3D26]" />
            </div>
            <div dir="ltr" className="grid grid-cols-3 gap-1.5 text-center text-[10.5px] font-extrabold tabular-nums">
              <div className="rounded-lg bg-emerald-50/70 px-1.5 py-1 text-[#0D9488]">
                {isRtl ? "بروتين" : "Protein"} {macroSplit.proteinGrams ? `${Math.round(macroSplit.proteinGrams)}g` : `${pPct}%`}
              </div>
              <div className="rounded-lg bg-orange-50/70 px-1.5 py-1 text-[#EA580C]">
                {isRtl ? "كارب" : "Carbs"} {macroSplit.carbsGrams ? `${Math.round(macroSplit.carbsGrams)}g` : `${cPct}%`}
              </div>
              <div className="rounded-lg bg-off-white px-1.5 py-1 text-dark-green">
                {isRtl ? "دهون" : "Fat"} {macroSplit.fatGrams ? `${Math.round(macroSplit.fatGrams)}g` : `${fPct}%`}
              </div>
            </div>
          </div>
        )}

        {/* Visual Protocol / Meal Timeline */}
        {timeline.length > 0 && (
          <div className="space-y-1.5">
            {timeline.slice(0, 6).map((step, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-2 rounded-xl border border-border-warm bg-white px-3 py-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-extrabold text-dark-green">
                    {step.icon ? `${step.icon} ` : ""}
                    {step.label}
                  </p>
                  <p className="text-[11px] text-dark-green/80 leading-snug">{step.detail}</p>
                </div>
                {step.highlight && (
                  <span dir="ltr" className="shrink-0 rounded-lg bg-off-white border border-border-warm px-2 py-0.5 text-[10px] font-extrabold text-primary-green tabular-nums">
                    {step.highlight}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Clinical Pro Tip */}
        {proTip && (
          <div className="rounded-xl border border-primary-green/25 bg-emerald-50/75 px-3 py-2 text-[11px] font-semibold text-dark-green leading-relaxed">
            💡 {proTip}
          </div>
        )}

        {/* 1-Tap Proactive Next-Step Follow-ups */}
        {onQuickReply && quickFollowUps.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {quickFollowUps.map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onQuickReply(q)}
                className="rounded-full border border-primary-green/30 bg-white px-3 py-1 text-[11px] font-bold text-dark-green hover:bg-primary-green hover:text-white transition cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (card.type === "food_confirmation") {
    const rawCandidates = Array.isArray(card.data.candidates)
      ? card.data.candidates
      : Array.isArray((card.data.pendingConfirmation as { candidates?: unknown } | undefined)?.candidates)
      ? ((card.data.pendingConfirmation as { candidates: unknown[] }).candidates)
      : [];
    const candidates = rawCandidates as Array<{ id: string; name: string; nameAr: string | null }>;
    if (candidates.length === 0) return null;

    const handleQuickPick = (replyText: string) => {
      if (!onQuickReply || confirmChoiceSent || confirmChoiceRef.current) return;
      confirmChoiceRef.current = true;
      setConfirmChoiceSent(true);
      onQuickReply(replyText);
    };

    return (
      <div className="mt-3 rounded-2xl border border-primary-green/25 bg-off-white p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-dark-green">
          <HelpCircle className="h-3.5 w-3.5 text-primary-green" aria-hidden="true" />
          <span>{isRtl ? "تأكيد الصنف المقترح" : "Confirm Suggested Food"}</span>
        </div>

        {onQuickReply && !confirmChoiceSent ? (
          candidates.length === 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleQuickPick(isRtl ? "نعم" : "Yes")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary-green px-3.5 py-1.5 text-xs font-bold text-white hover:bg-dark-green transition cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {isRtl
                  ? `نعم، ${candidates[0].nameAr || candidates[0].name}`
                  : `Yes, ${candidates[0].name}`}
              </button>
              <button
                type="button"
                onClick={() => handleQuickPick(isRtl ? "لا" : "No")}
                className="rounded-xl border border-border-warm bg-white px-3.5 py-1.5 text-xs font-semibold text-dark-green/80 hover:bg-off-white transition cursor-pointer"
              >
                {isRtl ? "لا" : "No"}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {candidates.map((c, idx) => {
                const label = isRtl ? c.nameAr || c.name : c.name;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleQuickPick(label)}
                    className="rounded-xl border border-primary-green/30 bg-white px-3 py-1.5 text-xs font-bold text-dark-green hover:bg-primary-green hover:text-white transition cursor-pointer"
                  >
                    {idx + 1}. {label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleQuickPick(isRtl ? "لا" : "No")}
                className="rounded-xl border border-border-warm bg-white px-3 py-1.5 text-xs font-semibold text-dark-green/80 hover:bg-off-white transition cursor-pointer"
              >
                {isRtl ? "لا شيء من هذه" : "None of these"}
              </button>
            </div>
          )
        ) : (
          <p className="text-[11px] font-medium text-dark-green/70">
            {confirmChoiceSent
              ? isRtl
                ? "تم إرسال اختيارك..."
                : "Selection sent..."
              : isRtl
                ? "يمكنك الرد بـ «نعم» أو «لا» أو كتابة اسم الصنف."
                : "You can reply Yes, No, or type the food name."}
          </p>
        )}
      </div>
    );
  }

  if (card.type === "food_investigation") {
    const dishName = String(card.data.dishName || (isRtl ? "وجبة مخصصة" : "Custom meal"));
    const known = Array.isArray(card.data.knownIngredients)
      ? (card.data.knownIngredients as Array<{ name?: string }>)
          .map((i) => i?.name)
          .filter((n): n is string => Boolean(n))
      : [];
    return (
      <div className="mt-3 rounded-2xl border border-primary-green/25 bg-off-white px-3.5 py-2.5 text-xs space-y-1.5">
        <div className="flex items-center gap-1.5 font-bold text-dark-green">
          <HelpCircle className="h-3.5 w-3.5 text-primary-green" aria-hidden="true" />
          <span>
            {isRtl ? `تحليل مكونات: ${dishName}` : `Analyzing ingredients: ${dishName}`}
          </span>
        </div>
        {known.length > 0 && (
          <p className="text-[11px] text-dark-green/80">
            {isRtl ? "المكونات المسجّلة حتى الآن: " : "Captured ingredients so far: "}
            <span className="font-semibold text-dark-green">{known.join(isRtl ? "، " : ", ")}</span>
          </p>
        )}
      </div>
    );
  }

  if (card.type === "multi_meal_confirmation") {
    const mealItems = Array.isArray(card.data.meals)
      ? (card.data.meals as Array<{
          name: string;
          mealType?: string;
          quantityGrams: number;
          calories: number;
          protein: number;
          carbs: number;
          fat: number;
          fiber?: number | null;
          source?: "verified_db" | "estimate";
          matchedFoodId?: string | null;
        }>)
      : [];
    const grandTotal = (card.data.grandTotal || {}) as {
      calories?: number;
      protein?: number;
      carbs?: number;
      fat?: number;
    };
    const title = String(
      card.data.title ||
        (isRtl ? `ملخص وجباتك (${mealItems.length})` : `Your Meals Summary (${mealItems.length})`)
    );
    if (mealItems.length === 0) return null;

    const mealTypeLabel = (t?: string) => {
      switch (t) {
        case "breakfast":
          return isRtl ? "فطور" : "Breakfast";
        case "lunch":
          return isRtl ? "غداء" : "Lunch";
        case "dinner":
          return isRtl ? "عشاء" : "Dinner";
        default:
          return isRtl ? "سناك" : "Snack";
      }
    };

    async function handleLogAllMeals() {
      if (!isAuthenticated) {
        onRequireAuth();
        return;
      }
      if (loggingRef.current || logged) return;
      loggingRef.current = true;
      setLogging(true);
      setLogError(null);
      try {
        for (let idx = 0; idx < mealItems.length; idx++) {
          const m = mealItems[idx];
          const res = await fetch("/api/meals", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: m.name,
              mealType: m.mealType || "snack",
              quantityGrams: m.quantityGrams || 100,
              calories: Math.round(m.calories || 0),
              protein: Number(m.protein || 0),
              carbs: Number(m.carbs || 0),
              fat: Number(m.fat || 0),
              fiber: m.fiber ?? null,
              source: m.source === "verified_db" ? "verified_db" : "estimate",
              matchedFoodId: m.matchedFoodId ?? null,
              idempotencyKey: `multi_${messageId}_${idx}`,
            }),
          });
          if (res.status === 401) {
            onRequireAuth();
            return;
          }
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            setLogError(
              localizeApiError(
                errData.errorCode,
                errData.error,
                isRtl,
                "تعذر تسجيل بعض الوجبات حالياً.",
                "Failed to log some meals."
              )
            );
            return;
          }
        }
        setLogged(true);
        onMealLogged();
      } catch {
        setLogError(isRtl ? "تعذر الاتصال بالخادم." : "Network error while logging meals.");
      } finally {
        loggingRef.current = false;
        setLogging(false);
      }
    }

    return (
      <div className="mt-3 rounded-2xl border border-primary-green/30 bg-off-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-extrabold text-sm text-dark-green">
            <Utensils className="h-4 w-4 text-primary-green shrink-0" aria-hidden="true" />
            <span>{title}</span>
          </div>
          <span className="rounded-full bg-primary-green/10 border border-primary-green/25 px-2.5 py-0.5 text-[11px] font-bold text-primary-green tabular-nums">
            {isRtl ? `${mealItems.length} وجبات` : `${mealItems.length} meals`}
          </span>
        </div>

        {/* Item-by-Item Meal Breakdown */}
        <div className="space-y-1.5">
          {mealItems.map((m, idx) => (
            <div
              key={`${m.name}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-warm bg-white px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-off-white border border-border-warm px-1.5 py-0.5 text-[10px] font-bold text-primary-green">
                    {mealTypeLabel(m.mealType)}
                  </span>
                  <span className="font-bold text-dark-green truncate">{m.name}</span>
                  <span className="text-[10px] text-dark-green/65 tabular-nums">({m.quantityGrams}g)</span>
                </div>
                <p dir="ltr" className="mt-0.5 text-start text-[10px] text-dark-green/70 tabular-nums">
                  P {m.protein}g · C {m.carbs}g · F {m.fat}g
                </p>
              </div>
              <span dir="ltr" className="shrink-0 font-extrabold text-dark-green tabular-nums">
                {Math.round(m.calories)} kcal
              </span>
            </div>
          ))}
        </div>

        {/* Grand Total Box */}
        <div className="rounded-xl border border-primary-green/30 bg-primary-green/10 p-3">
          <p className="text-[11px] font-extrabold text-primary-green mb-1.5">
            {isRtl ? "المجموع الكلي لكل الوجبات" : "Grand Total (All Meals)"}
          </p>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-lg bg-white/90 p-1.5">
              <p className="text-[10px] text-dark-green/75">{isRtl ? "سعرات" : "Kcal"}</p>
              <p className="text-sm font-extrabold text-dark-green tabular-nums">
                {Math.round(grandTotal.calories ?? 0)}
              </p>
            </div>
            <div className="rounded-lg bg-white/90 p-1.5">
              <p className="text-[10px] text-dark-green/75">{isRtl ? "بروتين" : "Protein"}</p>
              <p className="text-sm font-extrabold text-primary-green tabular-nums">
                {grandTotal.protein ?? 0}g
              </p>
            </div>
            <div className="rounded-lg bg-white/90 p-1.5">
              <p className="text-[10px] text-dark-green/75">{isRtl ? "كارب" : "Carbs"}</p>
              <p className="text-sm font-extrabold text-accent-orange-hover tabular-nums">
                {grandTotal.carbs ?? 0}g
              </p>
            </div>
            <div className="rounded-lg bg-white/90 p-1.5">
              <p className="text-[10px] text-dark-green/75">{isRtl ? "دهون" : "Fat"}</p>
              <p className="text-sm font-extrabold text-dark-green tabular-nums">
                {grandTotal.fat ?? 0}g
              </p>
            </div>
          </div>
        </div>

        {logError && (
          <p role="alert" className="text-xs font-semibold text-red-700">
            {logError}
          </p>
        )}

        {!logged ? (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              disabled={logging}
              onClick={handleLogAllMeals}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent-orange px-4 py-2 text-xs font-bold text-white hover:bg-accent-orange-hover transition cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {logging
                ? isRtl ? "جارٍ تسجيل الوجبات..." : "Logging meals..."
                : isRtl
                ? `تسجيل كل الوجبات دفعة واحدة (${mealItems.length})`
                : `Log All ${mealItems.length} Meals`}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs font-bold text-primary-green pt-1">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {isRtl
              ? `تم تسجيل جميع الوجبات (${mealItems.length}) وتحديث السعرات والماكروز بنجاح!`
              : `All ${mealItems.length} meals logged — daily totals updated!`}
          </div>
        )}
      </div>
    );
  }

  if (card.type === "usual_meal_recall") {
    const usualMealId = typeof card.data.usualMealId === "string" ? card.data.usualMealId : null;
    const name = String(card.data.name || (isRtl ? "أكلتك المعتادة" : "Your Usual Meal"));
    const calories = Math.round(Number(card.data.calories || 0));
    const protein = Math.round(Number(card.data.protein || 0) * 10) / 10;
    const carbs = Math.round(Number(card.data.carbs || 0) * 10) / 10;
    const fat = Math.round(Number(card.data.fat || 0) * 10) / 10;
    const fiber = card.data.fiber !== null && card.data.fiber !== undefined ? Number(card.data.fiber) : null;
    const quantityGrams = Number(card.data.quantityGrams || 100);
    const source = card.data.source === "verified_db" ? "verified_db" : "estimate";
    const matchedFoodId = typeof card.data.matchedFoodId === "string" ? card.data.matchedFoodId : null;
    const ingredientsSummary =
      typeof card.data.ingredientsSummary === "string" ? card.data.ingredientsSummary : null;

    async function handleLogSameAsUsual() {
      if (!isAuthenticated) {
        onRequireAuth();
        return;
      }
      if (loggingRef.current || logged) return;
      loggingRef.current = true;
      setLogging(true);
      setLogError(null);
      try {
        const res = await fetch("/api/meals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            mealType,
            quantityGrams,
            calories,
            protein,
            carbs,
            fat,
            fiber,
            source,
            matchedFoodId,
            idempotencyKey: `usual_${messageId}_${mealType}`,
          }),
        });
        if (res.status === 401) {
          onRequireAuth();
          return;
        }
        if (res.ok) {
          setLogged(true);
          if (usualMealId) {
            fetch("/api/usual-meals", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: usualMealId }),
            }).catch(() => {});
          }
          onMealLogged();
        } else {
          const data = await res.json().catch(() => ({}));
          setLogError(
            localizeApiError(data.errorCode, data.error, isRtl, "تعذر تسجيل الوجبة حالياً.", "Failed to log meal.")
          );
        }
      } catch {
        setLogError(isRtl ? "تعذر الاتصال بالخادم." : "Network error while logging meal.");
      } finally {
        loggingRef.current = false;
        setLogging(false);
      }
    }

    return (
      <div className="mt-3 rounded-2xl border border-primary-green/35 bg-off-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-extrabold text-sm text-dark-green">
            <BookmarkCheck className="h-4 w-4 text-primary-green shrink-0" aria-hidden="true" />
            <span>{name}</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-primary-green/25 bg-primary-green/10 px-2.5 py-0.5 text-[11px] font-bold text-primary-green">
            {isRtl ? "من أكلاتك المعتادة" : "Your Usual Meal"}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-white border border-border-warm p-2">
            <p className="text-[11px] text-dark-green/75">{isRtl ? "سعرات" : "Kcal"}</p>
            <p className="text-sm font-extrabold text-dark-green tabular-nums">{calories}</p>
          </div>
          <div className="rounded-xl bg-white border border-border-warm p-2">
            <p className="text-[11px] text-dark-green/75">{isRtl ? "بروتين" : "Protein"}</p>
            <p className="text-sm font-extrabold text-primary-green tabular-nums">{protein}g</p>
          </div>
          <div className="rounded-xl bg-white border border-border-warm p-2">
            <p className="text-[11px] text-dark-green/75">{isRtl ? "كارب" : "Carbs"}</p>
            <p className="text-sm font-extrabold text-accent-orange-hover tabular-nums">{carbs}g</p>
          </div>
          <div className="rounded-xl bg-white border border-border-warm p-2">
            <p className="text-[11px] text-dark-green/75">{isRtl ? "دهون" : "Fat"}</p>
            <p className="text-sm font-extrabold text-dark-green tabular-nums">{fat}g</p>
          </div>
        </div>

        {ingredientsSummary && (
          <p className="text-[11px] text-dark-green/75 leading-relaxed">
            <span className="font-bold text-dark-green">{isRtl ? "طريقتك المعتادة: " : "Your usual prep: "}</span>
            {ingredientsSummary}
          </p>
        )}

        {logError && (
          <p role="alert" className="text-xs font-semibold text-red-700">
            {logError}
          </p>
        )}

        {!logged ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <select
              aria-label={isRtl ? "نوع الوجبة" : "Meal type"}
              value={mealType}
              onChange={(e) => setMealType(e.target.value)}
              className="rounded-lg border border-border-warm bg-white px-2 py-1.5 text-xs font-semibold text-dark-green"
            >
              <option value="breakfast">{isRtl ? "فطور" : "Breakfast"}</option>
              <option value="lunch">{isRtl ? "غداء" : "Lunch"}</option>
              <option value="dinner">{isRtl ? "عشاء" : "Dinner"}</option>
              <option value="snack">{isRtl ? "سناك" : "Snack"}</option>
            </select>

            <div className="flex flex-wrap items-center gap-2">
              {onQuickReply && !confirmChoiceSent && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmChoiceSent(true);
                    onQuickReply(
                      isRtl
                        ? `عدّلت على «${name}» هالمرة — شو التغيير اللي عملته؟`
                        : `I changed «${name}» this time — let's adjust what I added or skipped.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-white px-3 py-1.5 text-xs font-semibold text-dark-green hover:bg-off-white transition cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {isRtl ? "في شي زدته أو نقصته" : "I changed something"}
                </button>
              )}
              <button
                type="button"
                disabled={logging}
                onClick={handleLogSameAsUsual}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary-green px-3.5 py-1.5 text-xs font-bold text-white hover:bg-dark-green transition cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {logging
                  ? isRtl ? "جارٍ التسجيل..." : "Logging..."
                  : isRtl ? "نعم، زي العادة — سجّلها" : "Yes, log as usual"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs font-bold text-primary-green pt-1">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {isRtl ? "تم تسجيل أكلتك المعتادة وتحديث سعراتك فوراً!" : "Usual meal logged — your daily totals are updated!"}
          </div>
        )}
      </div>
    );
  }

  const parsedGrams = Number(gramsInput);
  const grams = Number.isFinite(parsedGrams) && parsedGrams >= 1 ? parsedGrams : Number(card.data.quantityGrams || 100);
  const baseGrams = Math.max(1, Number(card.data.quantityGrams || 100));
  const scale = grams / baseGrams;

  if (card.type === "meal_confirmation" || card.type === "food_info") {
    const calories = Math.round(Number(card.data.calories || 0) * scale);
    const protein = Math.round(Number(card.data.protein || 0) * scale * 10) / 10;
    const carbs = Math.round(Number(card.data.carbs || 0) * scale * 10) / 10;
    const fat = Math.round(Number(card.data.fat || 0) * scale * 10) / 10;
    const name = String(card.data.name || (isRtl ? "وجبة" : "Meal"));
    const confidence = typeof card.data.confidence === "string" ? card.data.confidence : null;
    const isVerified = card.data.source === "verified_db" || confidence === "VERIFIED";
    const isCalculated = !isVerified && (card.data.source === "calculated" || confidence === "CALCULATED");
    const matchedFoodId = card.data.matchedFoodId ? String(card.data.matchedFoodId) : null;
    const ingredientBreakdown = Array.isArray(card.data.ingredientBreakdown)
      ? (card.data.ingredientBreakdown as Array<{
          name: string;
          matchedName: string | null;
          quantityGrams: number;
          calories: number;
          source: string;
        }>)
      : [];
    const uncertaintyNote = isRtl
      ? typeof card.data.uncertaintyNoteAr === "string"
        ? card.data.uncertaintyNoteAr
        : null
      : typeof card.data.uncertaintyNoteEn === "string"
      ? card.data.uncertaintyNoteEn
      : null;
    const estimatedRange =
      card.data.estimatedRange && typeof card.data.estimatedRange === "object"
        ? (card.data.estimatedRange as {
            caloriesLow: number;
            caloriesHigh: number;
            proteinLow: number;
            proteinHigh: number;
            carbsLow: number;
            carbsHigh: number;
            fatLow: number;
            fatHigh: number;
          })
        : null;

    async function handleConfirm() {
      if (!isAuthenticated) {
        onRequireAuth();
        return;
      }
      if (loggingRef.current || logged) return;
      loggingRef.current = true;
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
          }),
        });
        if (res.status === 401) {
          onRequireAuth();
          return;
        }
        if (res.ok) {
          setLogged(true);
          onMealLogged();
        } else {
          const data = await res.json().catch(() => ({}));
          setLogError(
            localizeApiError(
              data.errorCode,
              data.error,
              isRtl,
              "تعذر حفظ الوجبة، حاول مرة أخرى.",
              "Failed to save meal. Please retry."
            )
          );
        }
      } catch {
        setLogError(isRtl ? "تعذر الاتصال بالخادم لحفظ الوجبة." : "Network error while saving meal.");
      } finally {
        loggingRef.current = false;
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
              ? isRtl
                ? "موثّق من القاعدة"
                : "Verified DB"
              : isCalculated
              ? isRtl
                ? "محسوب من المكونات"
                : "Calculated"
              : isRtl
              ? "تقدير غذائي"
              : "Estimated"}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-white p-2 border border-border-warm">
            <p className="text-[11px] text-dark-green/80">{isRtl ? "سعرات" : "Kcal"}</p>
            <p className="font-extrabold text-sm text-dark-green tabular-nums">{calories}</p>
          </div>
          <div className="rounded-xl bg-white p-2 border border-border-warm">
            <p className="text-[11px] text-dark-green/80">{isRtl ? "بروتين" : "Protein"}</p>
            <p className="font-extrabold text-sm text-primary-green tabular-nums">{protein}g</p>
          </div>
          <div className="rounded-xl bg-white p-2 border border-border-warm">
            <p className="text-[11px] text-dark-green/80">{isRtl ? "كارب" : "Carbs"}</p>
            <p className="font-extrabold text-sm text-accent-orange tabular-nums">{carbs}g</p>
          </div>
          <div className="rounded-xl bg-white p-2 border border-border-warm">
            <p className="text-[11px] text-dark-green/80">{isRtl ? "دهون" : "Fat"}</p>
            <p className="font-extrabold text-sm text-dark-green tabular-nums">{fat}g</p>
          </div>
        </div>

        {estimatedRange && (
          <div className="rounded-xl border border-accent-orange/25 bg-white px-3 py-2 text-[11px] text-dark-green/85 flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-accent-orange-hover">
              {isRtl ? "النطاق التقديري (بسبب التقدير):" : "Estimated Range:"}
            </span>
            <span dir="ltr" className="font-extrabold tabular-nums text-dark-green">
              {Math.round(estimatedRange.caloriesLow * scale)}–{Math.round(estimatedRange.caloriesHigh * scale)} kcal
              {" · "}P {Math.round(estimatedRange.proteinLow * scale)}–{Math.round(estimatedRange.proteinHigh * scale)}g
              {" · "}C {Math.round(estimatedRange.carbsLow * scale)}–{Math.round(estimatedRange.carbsHigh * scale)}g
              {" · "}F {Math.round(estimatedRange.fatLow * scale)}–{Math.round(estimatedRange.fatHigh * scale)}g
            </span>
          </div>
        )}

        {ingredientBreakdown.length > 0 && (
          <details className="rounded-xl border border-border-warm bg-white px-3 py-2 text-[11px] text-dark-green/85">
            <summary className="cursor-pointer font-bold text-primary-green">
              {isRtl
                ? `تفصيل الحساب من المكونات (${ingredientBreakdown.length})`
                : `Ingredient Calculation Breakdown (${ingredientBreakdown.length})`}
            </summary>
            <ul className="mt-2 space-y-1 border-t border-border-warm pt-1.5">
              {ingredientBreakdown.map((item, idx) => (
                <li key={`${item.name}-${idx}`} className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">
                    {item.matchedName || item.name} ({item.quantityGrams}g)
                  </span>
                  <span dir="ltr" className="shrink-0 tabular-nums font-bold text-dark-green">
                    {item.source === "unresolved"
                      ? isRtl
                        ? "غير متوفر"
                        : "N/A"
                      : `${item.calories} kcal`}
                  </span>
                </li>
              ))}
            </ul>
            {uncertaintyNote && (
              <p className="mt-2 border-t border-border-warm pt-1.5 text-[11px] text-dark-green/75 leading-relaxed">
                {uncertaintyNote}
              </p>
            )}
          </details>
        )}

        {logError && (
          <p role="alert" className="text-xs font-semibold text-red-700">
            {logError}
          </p>
        )}
        {usualError && (
          <p role="alert" className="text-xs font-semibold text-red-700">
            {usualError}
          </p>
        )}

        {!logged ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2 text-xs">
              <input
                type="text"
                inputMode="numeric"
                aria-label={isRtl ? "الكمية بالغرام" : "Quantity in grams"}
                value={gramsInput}
                onChange={(e) => setGramsInput(e.target.value.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, ""))}
                className="w-20 rounded-lg border border-border-warm bg-white px-2 py-1 text-xs font-bold text-dark-green tabular-nums"
              />
              <span className="text-dark-green/80">{isRtl ? "غرام" : "g"}</span>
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

            <div className="flex flex-wrap items-center gap-2">
              {card.type === "meal_confirmation" && (
                <button
                  type="button"
                  onClick={() => setCancelled(true)}
                  className="rounded-xl border border-border-warm bg-white px-3 py-1.5 text-xs font-semibold text-dark-green/80 hover:bg-off-white cursor-pointer"
                >
                  {isRtl ? "إلغاء" : "Cancel"}
                </button>
              )}
              <button
                type="button"
                disabled={savingUsual || savedAsUsual}
                onClick={async () => {
                  if (!isAuthenticated) {
                    onRequireAuth();
                    return;
                  }
                  if (savingUsualRef.current || savedAsUsual) return;
                  savingUsualRef.current = true;
                  setSavingUsual(true);
                  setUsualError(null);
                  try {
                    const summary =
                      ingredientBreakdown.length > 0
                        ? ingredientBreakdown
                            .map((i) => `${i.matchedName || i.name} (${i.quantityGrams}g)`)
                            .join("، ")
                            .slice(0, 280)
                        : null;
                    const res = await fetch("/api/usual-meals", {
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
                        fiber:
                          card.data?.fiber !== null && card.data?.fiber !== undefined
                            ? Math.round(Number(card.data.fiber) * scale * 10) / 10
                            : null,
                        source: isVerified ? "verified_db" : "estimate",
                        matchedFoodId:
                          typeof card.data?.matchedFoodId === "string" ? card.data.matchedFoodId : null,
                        ingredientsSummary: summary,
                      }),
                    });
                    if (res.status === 401) {
                      onRequireAuth();
                      return;
                    }
                    if (res.ok) {
                      setSavedAsUsual(true);
                    } else {
                      setUsualError(isRtl ? "تعذر حفظ الأكلة المعتادة." : "Could not save usual meal.");
                    }
                  } catch {
                    setUsualError(isRtl ? "تعذر الاتصال بالخادم." : "Network error.");
                  } finally {
                    savingUsualRef.current = false;
                    setSavingUsual(false);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-75 ${
                  savedAsUsual
                    ? "border-primary-green bg-primary-green/10 text-primary-green"
                    : "border-primary-green/35 bg-white text-primary-green hover:bg-primary-green/5"
                }`}
              >
                {savedAsUsual ? (
                  <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {savedAsUsual
                  ? isRtl ? "محفوظة كأكلتك المعتادة ✓" : "Saved as Usual ✓"
                  : savingUsual
                  ? isRtl ? "جارٍ الحفظ..." : "Saving..."
                  : isRtl ? "حفظ كأكلتي المعتادة" : "Save as Usual"}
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
                  : isRtl ? "أضف إلى وجبات اليوم" : "Add to Today's Meals"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-primary-green">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {isRtl ? "تم تسجيل الوجبة وتحديث السعرات والماكروز واللهب بنجاح!" : "Meal logged — calories, macros & flame updated!"}
            </div>
            {!savedAsUsual && isAuthenticated && (
              <button
                type="button"
                disabled={savingUsual}
                onClick={async () => {
                  setSavingUsual(true);
                  try {
                    const res = await fetch("/api/usual-meals", {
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
                        fiber:
                          card.data?.fiber !== null && card.data?.fiber !== undefined
                            ? Math.round(Number(card.data.fiber) * scale * 10) / 10
                            : null,
                        source: isVerified ? "verified_db" : "estimate",
                        matchedFoodId:
                          typeof card.data?.matchedFoodId === "string" ? card.data.matchedFoodId : null,
                      }),
                    });
                    if (res.ok) setSavedAsUsual(true);
                  } finally {
                    setSavingUsual(false);
                  }
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-green hover:underline cursor-pointer"
              >
                <Bookmark className="h-3 w-3" aria-hidden="true" />
                {isRtl ? "حفظها أيضاً كأكلتي المعتادة" : "Also save as Usual"}
              </button>
            )}
            {savedAsUsual && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-green">
                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {isRtl ? "محفوظة كأكلتك المعتادة" : "Saved as Usual"}
              </span>
            )}
          </div>
        )}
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
