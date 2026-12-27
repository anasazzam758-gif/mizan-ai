"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";
import { Search, ArrowRight, ArrowLeft } from "lucide-react";

interface FoodItem {
  id: string;
  name: string;
  nameAr: string | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export default function FoodExplorerPage() {
  const { isRtl } = useLocale();
  const [query, setQuery] = useState("");
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`/api/foods?q=${encodeURIComponent(query)}`)
        .then((r) => (r.ok ? r.json() : { foods: [] }))
        .then((d) => setFoods(d.foods || []))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  return (
    <div className="min-h-screen bg-off-white">
      <header className="border-b border-border-warm bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <span>{isRtl ? "ميزان — مستكشف الأطعمة" : "Mizan — Food Explorer"}</span>
          </Link>
          <Link href="/" className="inline-flex items-center gap-1 text-xs font-bold text-primary-green hover:underline">
            {isRtl ? <ArrowRight className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
            {isRtl ? "العودة للمحادثة" : "Back to Chat"}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 space-y-6">
        <div className="flex items-center gap-2 rounded-2xl border border-border-warm bg-white px-4 py-3 shadow-xs">
          <Search className="h-4 w-4 text-dark-green/50" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isRtl ? "ابحث في قاعدة بيانات ميزان (دجاج، منقوشة، رز...)" : "Search Mizan food database..."}
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        {loading ? (
          <p className="text-center text-sm text-dark-green/60 py-10">
            {isRtl ? "جارٍ البحث في قاعدة البيانات..." : "Searching database..."}
          </p>
        ) : foods.length === 0 ? (
          <p className="text-center text-sm text-dark-green/60 py-10">
            {isRtl ? "لم يتم العثور على أصناف مطابقة." : "No matching foods found."}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {foods.map((f) => (
              <div key={f.id} className="rounded-2xl border border-border-warm bg-white p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-sm text-dark-green">
                    {isRtl && f.nameAr ? f.nameAr : f.name}
                  </h3>
                  <span className="rounded-full bg-accent-orange/15 px-2.5 py-0.5 text-xs font-extrabold text-accent-orange tabular-nums">
                    {Math.round(f.calories)} kcal
                  </span>
                </div>
                <p className="text-[11px] text-dark-green/60">{isRtl ? "لكل 100 غرام" : "Per 100g"}</p>
                <div className="flex justify-between pt-1 text-xs font-semibold text-dark-green/80 border-t border-border-warm">
                  <span>P: {f.protein}g</span>
                  <span>C: {f.carbs}g</span>
                  <span>F: {f.fat}g</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
