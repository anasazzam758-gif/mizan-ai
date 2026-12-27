"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";

export default function SignUpPage() {
  const { isRtl } = useLocale();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/sign-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign up failed");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-off-white px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-border-warm bg-white p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2">
            <MizanLogo size={42} />
          </Link>
          <h1 className="text-2xl font-extrabold text-dark-green">
            {isRtl ? "إنشاء حساب في ميزان" : "Create your Mizan account"}
          </h1>
        </div>

        <a
          href="/api/auth/google"
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-border-warm bg-off-white py-3 text-sm font-bold text-dark-green hover:border-primary-green transition"
        >
          {isRtl ? "التسجيل السريع عبر Google" : "Sign up with Google"}
        </a>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-dark-green mb-1">
              {isRtl ? "الاسم" : "Name"}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-border-warm bg-off-white px-3.5 py-2.5 text-sm outline-none focus:border-primary-green"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-dark-green mb-1">
              {isRtl ? "البريد الإلكتروني" : "Email"}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-border-warm bg-off-white px-3.5 py-2.5 text-sm outline-none focus:border-primary-green"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-dark-green mb-1">
              {isRtl ? "كلمة المرور (8 أحرف على الأقل)" : "Password (8+ characters)"}
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-border-warm bg-off-white px-3.5 py-2.5 text-sm outline-none focus:border-primary-green"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-accent-orange py-3 text-sm font-bold text-white hover:bg-accent-orange-hover disabled:opacity-50 cursor-pointer"
          >
            {loading ? (isRtl ? "جارٍ الإنشاء..." : "Creating...") : isRtl ? "إنشاء الحساب" : "Create Account"}
          </button>
        </form>

        <p className="text-center text-xs text-dark-green/70">
          {isRtl ? "لديك حساب بالفعل؟ " : "Already have an account? "}
          <Link href="/sign-in" className="font-bold text-primary-green hover:underline">
            {isRtl ? "تسجيل الدخول" : "Sign In"}
          </Link>
        </p>
      </div>
    </div>
  );
}
