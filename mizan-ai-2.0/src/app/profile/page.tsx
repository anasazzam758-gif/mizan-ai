"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";

export default function ProfilePage() {
  const { isRtl } = useLocale();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  const [age, setAge] = useState(24);
  const [sex, setSex] = useState("male");
  const [heightCm, setHeightCm] = useState(175);
  const [weightKg, setWeightKg] = useState(80);
  const [goal, setGoal] = useState("weight_loss");
  const [activityLevel, setActivityLevel] = useState("moderate");
  const [sleepHours, setSleepHours] = useState(7.5);
  const [customCalorieTarget, setCustomCalorieTarget] = useState<string>("");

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
          if (p.age) setAge(p.age);
          if (p.sex) setSex(p.sex);
          if (p.heightCm) setHeightCm(p.heightCm);
          if (p.weightKg) setWeightKg(p.weightKg);
          if (p.goal) setGoal(p.goal);
          if (p.activityLevel) setActivityLevel(p.activityLevel);
          if (p.sleepHours) setSleepHours(p.sleepHours);
          if (p.dailyCalorieTarget) setCustomCalorieTarget(String(p.dailyCalorieTarget));
        }
      })
      .finally(() => setLoading(false));
  }, [router]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(false);
    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        age: Number(age),
        sex,
        heightCm: Number(heightCm),
        weightKg: Number(weightKg),
        goal,
        activityLevel,
        sleepHours: Number(sleepHours),
        customCalorieTarget: customCalorieTarget ? Number(customCalorieTarget) : null,
      }),
    });
    setSaving(false);
    if (res.ok) setSavedMsg(true);
  }

  async function handleDeleteAccount() {
    if (!confirm(isRtl ? "هل أنت متأكد من حذف حسابك وجميع بياناتك نهائياً؟" : "Permanently delete your account and all data?")) {
      return;
    }
    const res = await fetch("/api/profile", { method: "DELETE" });
    if (res.ok) router.push("/");
  }

  if (loading) return <div className="p-10 text-center text-sm">Loading...</div>;

  return (
    <div className="min-h-screen bg-off-white">
      <header className="border-b border-border-warm bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <span>{isRtl ? "ملفي الغذائي" : "My Nutrition Profile"}</span>
          </Link>
          <Link href="/" className="text-xs font-bold text-primary-green hover:underline">
            {isRtl ? "العودة للمحادثة" : "Back to Chat"}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <form onSubmit={handleSave} className="rounded-3xl border border-border-warm bg-white p-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold mb-1">{isRtl ? "العمر" : "Age"}</label>
              <input type="number" value={age} onChange={(e) => setAge(Number(e.target.value))} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">{isRtl ? "الجنس" : "Sex"}</label>
              <select value={sex} onChange={(e) => setSex(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm">
                <option value="male">{isRtl ? "ذكر" : "Male"}</option>
                <option value="female">{isRtl ? "أنثى" : "Female"}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">{isRtl ? "الطول (سم)" : "Height (cm)"}</label>
              <input type="number" value={heightCm} onChange={(e) => setHeightCm(Number(e.target.value))} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">{isRtl ? "الوزن (كغ)" : "Weight (kg)"}</label>
              <input type="number" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">{isRtl ? "الهدف" : "Goal"}</label>
              <select value={goal} onChange={(e) => setGoal(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm">
                <option value="weight_loss">{isRtl ? "خسارة الوزن" : "Weight Loss"}</option>
                <option value="maintain">{isRtl ? "ثبات الوزن" : "Maintain"}</option>
                <option value="muscle_gain">{isRtl ? "بناء العضل" : "Muscle Gain"}</option>
                <option value="healthy_eating">{isRtl ? "تغذية صحية" : "Healthy Eating"}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">{isRtl ? "مستوى النشاط" : "Activity Level"}</label>
              <select value={activityLevel} onChange={(e) => setActivityLevel(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm">
                <option value="sedentary">{isRtl ? "خامل" : "Sedentary"}</option>
                <option value="light">{isRtl ? "خفيف" : "Light"}</option>
                <option value="moderate">{isRtl ? "متوسط" : "Moderate"}</option>
                <option value="active">{isRtl ? "نشيط" : "Active"}</option>
                <option value="very_active">{isRtl ? "نشيط جداً" : "Very Active"}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">{isRtl ? "ساعات النوم اليومية" : "Sleep Hours"}</label>
              <input type="number" step="0.5" value={sleepHours} onChange={(e) => setSleepHours(Number(e.target.value))} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">{isRtl ? "هدف سعرات مخصص (اختياري)" : "Custom Calorie Target (optional)"}</label>
              <input type="number" placeholder={isRtl ? "اتركه فارغاً للحساب التلقائي" : "Leave blank to auto-calculate"} value={customCalorieTarget} onChange={(e) => setCustomCalorieTarget(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm" />
            </div>
          </div>

          {savedMsg && (
            <p className="text-xs font-bold text-primary-green">
              {isRtl ? "تم حفظ ملفك وتحديث أهدافك بنجاح!" : "Profile saved and daily targets updated!"}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-accent-orange px-6 py-2.5 text-sm font-bold text-white hover:bg-accent-orange-hover cursor-pointer"
          >
            {saving ? "..." : isRtl ? "حفظ التعديلات" : "Save Profile"}
          </button>
        </form>

        <div className="rounded-3xl border border-red-200 bg-white p-6 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-red-700">{isRtl ? "حذف الحساب والبيانات" : "Delete Account & Data"}</h3>
            <p className="text-xs text-dark-green/65">{isRtl ? "يحذف جميع محادثاتك ووجباتك وملفك نهائياً." : "Permanently deletes all your meals, chats, and profile."}</p>
          </div>
          <button onClick={handleDeleteAccount} className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 cursor-pointer">
            {isRtl ? "حذف نهائي" : "Delete"}
          </button>
        </div>
      </main>
    </div>
  );
}
