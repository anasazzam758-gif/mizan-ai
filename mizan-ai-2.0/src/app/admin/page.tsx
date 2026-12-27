"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MizanLogo } from "@/components/MizanLogo";

interface AdminFood {
  id: string;
  name: string;
  nameAr: string | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export default function AdminPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [foods, setFoods] = useState<AdminFood[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [foodMsg, setFoodMsg] = useState<string | null>(null);

  const [newId, setNewId] = useState("");
  const [newNameEn, setNewNameEn] = useState("");
  const [newNameAr, setNewNameAr] = useState("");
  const [newCalories, setNewCalories] = useState("150");
  const [newProtein, setNewProtein] = useState("10");
  const [newCarbs, setNewCarbs] = useState("15");
  const [newFat, setNewFat] = useState("5");

  async function loadAdminData() {
    try {
      const r = await fetch("/api/admin/overview");
      if (!r.ok) {
        throw new Error(r.status === 401 ? "Sign in required (Admin Only)" : "Access Denied (Admin Only)");
      }
      const overview = await r.json();
      setData(overview);

      const fRes = await fetch("/api/admin/foods");
      if (fRes.ok) {
        const fData = await fRes.json();
        setFoods(fData.foods || []);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Access Denied");
    }
  }

  useEffect(() => {
    loadAdminData();
  }, []);

  async function handleCreateFood(e: React.FormEvent) {
    e.preventDefault();
    setFoodMsg(null);
    const res = await fetch("/api/admin/foods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: newId.trim().toLowerCase(),
        nameEn: newNameEn.trim(),
        nameAr: newNameAr.trim(),
        caloriesKcal: Number(newCalories),
        proteinG: Number(newProtein),
        carbsG: Number(newCarbs),
        fatG: Number(newFat),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFoodMsg(d.error || "Failed to add food.");
      return;
    }
    setFoodMsg("Food entry added.");
    setNewId("");
    setNewNameEn("");
    setNewNameAr("");
    loadAdminData();
  }

  async function handleDeleteFood(id: string) {
    const res = await fetch(`/api/admin/foods?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setFoods((prev) => prev.filter((f) => f.id !== id));
    }
  }

  return (
    <div className="min-h-screen bg-off-white p-6">
      <main className="mx-auto max-w-5xl space-y-6">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <h1 className="text-lg font-extrabold">Mizan Admin Monitoring</h1>
          </Link>
          <Link href="/" className="text-xs font-bold text-primary-green hover:underline">
            Back to App
          </Link>
        </header>

        {err ? (
          <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 p-6 text-sm font-bold text-red-800">
            {err}
          </div>
        ) : !data ? (
          <p role="status" className="text-sm text-dark-green/75">Loading metrics...</p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl bg-white border border-border-warm p-5">
                <p className="text-xs text-dark-green/75">Users</p>
                <p className="text-2xl font-extrabold">{String(data.usersCount)}</p>
              </div>
              <div className="rounded-2xl bg-white border border-border-warm p-5">
                <p className="text-xs text-dark-green/75">Logged Meals</p>
                <p className="text-2xl font-extrabold">{String(data.mealsCount)}</p>
              </div>
              <div className="rounded-2xl bg-white border border-border-warm p-5">
                <p className="text-xs text-dark-green/75">Conversations</p>
                <p className="text-2xl font-extrabold">{String(data.conversationsCount)}</p>
              </div>
              <div className="rounded-2xl bg-white border border-border-warm p-5">
                <p className="text-xs text-dark-green/75">Foods / Gemini</p>
                <p className="text-lg font-extrabold text-primary-green">
                  {String(data.foodsCount)} · {data.geminiConfigured ? "Configured" : "Missing"}
                </p>
              </div>
            </div>

            <section className="rounded-3xl bg-white border border-border-warm p-6 space-y-4">
              <h2 className="text-base font-extrabold text-dark-green">Food Database Management</h2>
              <form onSubmit={handleCreateFood} className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="admin-food-id" className="block text-xs font-bold mb-1">ID (kebab-case)</label>
                  <input id="admin-food-id" required value={newId} onChange={(e) => setNewId(e.target.value)} placeholder="custom-hummus-bowl" className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="admin-food-en" className="block text-xs font-bold mb-1">English Name</label>
                  <input id="admin-food-en" required value={newNameEn} onChange={(e) => setNewNameEn(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="admin-food-ar" className="block text-xs font-bold mb-1">Arabic Name</label>
                  <input id="admin-food-ar" required value={newNameAr} onChange={(e) => setNewNameAr(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="admin-food-kcal" className="block text-xs font-bold mb-1">Kcal / 100g</label>
                  <input id="admin-food-kcal" type="number" required value={newCalories} onChange={(e) => setNewCalories(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="admin-food-p" className="block text-xs font-bold mb-1">Protein (g)</label>
                  <input id="admin-food-p" type="number" step="0.1" required value={newProtein} onChange={(e) => setNewProtein(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="admin-food-c" className="block text-xs font-bold mb-1">Carbs (g)</label>
                    <input id="admin-food-c" type="number" step="0.1" required value={newCarbs} onChange={(e) => setNewCarbs(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label htmlFor="admin-food-f" className="block text-xs font-bold mb-1">Fat (g)</label>
                    <input id="admin-food-f" type="number" step="0.1" required value={newFat} onChange={(e) => setNewFat(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                  </div>
                </div>
                <div className="sm:col-span-3 flex items-center gap-3">
                  <button type="submit" className="rounded-xl bg-accent-orange px-4 py-2 text-xs font-bold text-white hover:bg-accent-orange-hover cursor-pointer">
                    Add Food Entry
                  </button>
                  {foodMsg && <span className="text-xs font-semibold text-primary-green">{foodMsg}</span>}
                </div>
              </form>

              <div className="divide-y divide-border-warm max-h-72 overflow-y-auto">
                {foods.slice(0, 15).map((f) => (
                  <div key={f.id} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <span className="font-bold text-dark-green">{f.name}</span>
                      {f.nameAr && <span className="ms-2 text-dark-green/75">{f.nameAr}</span>}
                      <span className="ms-2 text-dark-green/75">({f.calories ?? "—"} kcal)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFood(f.id)}
                      className="text-red-700 hover:underline font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
