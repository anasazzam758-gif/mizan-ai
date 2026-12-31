"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";
import { Search, ArrowRight, ArrowLeft, Sparkles } from "lucide-react";

interface FoodItem {
  id: string;
  name: string;
  nameAr: string | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  hasNutritionData?: boolean;
  isEstimated?: boolean;
}

export default function FoodExplorerPage() {
  const { isRtl } = useLocale();
  const [query, setQuery] = useState("");
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [isSuggestion, setIsSuggestion] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      setLoadError(null);
      fetch(`/api/foods?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((r) => {
          if (!r.ok) throw new Error("Failed to load foods");
          return r.json();
        })
        .then((d) => {
          setFoods(d.foods || []);
          setIsSuggestion(Boolean(d.isSuggestion));
        })
        .catch((err) => {
          if (err instanceof Error && err.name === "AbortError") return;
          setFoods([]);
          setIsSuggestion(false);
          setLoadError(isRtl ? "تعذر تحميل قاعدة بيانات الأطعمة." : "Unable to load food database.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [query, isRtl]);

  return (
    <div className="min-h-screen bg-off-white">
      <header className="border-b border-border-warm bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <span>{isRtl ? "ميزانك — مستكشف الأطعمة" : "Mizanak — Food Explorer"}</span>
          </Link>
          <Link href="/" className="inline-flex items-center gap-1 text-xs font-bold text-primary-green hover:underline">
            {isRtl ? <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            {isRtl ? "العودة للمحادثة" : "Back to Chat"}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 space-y-6">
        <h1 className="text-xl font-extrabold text-dark-green">
          {isRtl ? "قاعدة بيانات ميزانك الغذائية" : "Mizanak Verified Food Database"}
        </h1>

        <div className="flex items-center gap-2 rounded-2xl border border-border-warm bg-white px-4 py-3 shadow-xs">
          <Search className="h-4 w-4 text-dark-green/70" aria-hidden="true" />
          <input
            type="search"
            aria-label={isRtl ? "ابحث في قاعدة بيانات الأطعمة" : "Search food database"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isRtl ? "ابحث في قاعدة بيانات ميزانك (دجاج، منقوشة، رز...)" : "Search Mizanak food database..."}
            className="w-full bg-transparent text-sm text-dark-green outline-none placeholder:text-dark-green/65"
          />
        </div>

        {loadError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-800">
            {loadError}
          </div>
        )}

        {!loading && isSuggestion && foods.length > 0 && query.trim().length > 0 && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-primary-green/25 bg-primary-green/5 px-4 py-2.5 text-xs font-semibold text-dark-green"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-primary-green" aria-hidden="true" />
            <span>
              {isRtl
                ? `لم يتم العثور على تطابق حرفي لـ «${query.trim()}» — نعرض أقرب الأصناف المقترحة من قاعدة بيانات ميزانك:`
                : `No exact match for "${query.trim()}" — showing closest suggested foods from Mizanak's database:`}
            </span>
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading foods">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="rounded-2xl border border-border-warm bg-white p-4 space-y-3 animate-pulse">
                <div className="flex justify-between gap-2">
                  <div className="h-4 w-32 rounded-lg bg-border-warm/70" />
                  <div className="h-5 w-16 rounded-full bg-border-warm/70" />
                </div>
                <div className="h-3 w-28 rounded bg-border-warm/60" />
                <div className="flex justify-between pt-2 border-t border-border-warm">
                  <div className="h-3 w-12 rounded bg-border-warm/60" />
                  <div className="h-3 w-12 rounded bg-border-warm/60" />
                  <div className="h-3 w-12 rounded bg-border-warm/60" />
                </div>
              </div>
            ))}
          </div>
        ) : foods.length === 0 ? (
          <p className="text-center text-sm text-dark-green/75 py-10">
            {isRtl ? "لم يتم العثور على أصناف مطابقة." : "No matching foods found."}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {foods.map((f) => (
              <article key={f.id} className="rounded-2xl border border-border-warm bg-white p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="font-bold text-sm text-dark-green">
                      {isRtl && f.nameAr ? f.nameAr : f.name}
                    </h2>
                    {isSuggestion && (
                      <span className="rounded-full border border-primary-green/25 bg-primary-green/10 px-2 py-0.5 text-[10px] font-bold text-dark-green">
                        {isRtl ? "اقتراح" : "Suggested"}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 rounded-full bg-accent-orange/10 px-2.5 py-0.5 text-xs font-extrabold text-accent-orange-hover tabular-nums">
                    {f.calories !== null ? `${Math.round(f.calories)} kcal` : isRtl ? "راجع العبوة" : "Check label"}
                  </span>
                </div>
                <p className="text-xs text-dark-green/75">
                  {isRtl ? "لكل 100 غرام" : "Per 100g"} ·{" "}
                  {f.calories === null
                    ? isRtl ? "بيانات غير متوفرة" : "Data unavailable"
                    : f.isEstimated
                    ? isRtl ? "تقدير إقليمي" : "Regional estimate"
                    : isRtl ? "موثّق" : "Verified"}
                </p>
                <div className="flex justify-between pt-1 text-xs font-semibold text-dark-green/85 border-t border-border-warm">
                  <span>P: {f.protein !== null ? `${f.protein}g` : "—"}</span>
                  <span>C: {f.carbs !== null ? `${f.carbs}g` : "—"}</span>
                  <span>F: {f.fat !== null ? `${f.fat}g` : "—"}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
