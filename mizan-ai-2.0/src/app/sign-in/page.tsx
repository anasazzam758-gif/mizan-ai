"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";

export default function SignInPage() {
  const { isRtl } = useLocale();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthErr = params.get("error");
    if (oauthErr) {
      setError(
        isRtl
          ? "تعذر تسجيل الدخول عبر Google. يرجى المحاولة مرة أخرى."
          : "Google sign-in could not be completed. Please try again."
      );
    }
  }, [isRtl]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        return;
      }
      const isAdmin = data.user?.role === "SUPER_ADMIN" || data.user?.role === "ADMIN";
      router.push(isAdmin ? "/admin" : "/");
      router.refresh();
    } catch {
      setError(isRtl ? "تعذر الاتصال بالخادم." : "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-off-white px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-border-warm bg-white p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <Link href="/" className="inline-flex items-center gap-2">
            <MizanLogo size={42} />
          </Link>
          <h1 className="text-2xl font-extrabold text-dark-green">
            {isRtl ? "تسجيل الدخول إلى ميزان" : "Sign in to Mizan"}
          </h1>
          <p className="text-xs text-dark-green/75">
            {isRtl
              ? "سيتم حفظ ونقل محادثتك الحالية تلقائياً إلى حسابك."
              : "Your current guest conversation transfers automatically."}
          </p>
        </div>

        <a
          href="/api/auth/google"
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-border-warm bg-off-white py-3 text-sm font-bold text-dark-green hover:border-primary-green transition"
        >
          {isRtl ? "المتابعة باستخدام Google" : "Continue with Google"}
        </a>

        <div className="relative text-center text-xs text-dark-green/75">
          <span className="bg-white px-3 relative z-10">{isRtl ? "أو بالبريد الإلكتروني" : "or with email"}</span>
          <div className="absolute inset-x-0 top-1/2 h-px bg-border-warm" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-800">
              {error}
            </div>
          )}
          <div>
            <label htmlFor="signin-email" className="block text-xs font-bold text-dark-green mb-1">
              {isRtl ? "البريد الإلكتروني" : "Email"}
            </label>
            <input
              id="signin-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-border-warm bg-off-white px-3.5 py-2.5 text-sm outline-none focus:border-primary-green"
            />
          </div>
          <div>
            <label htmlFor="signin-password" className="block text-xs font-bold text-dark-green mb-1">
              {isRtl ? "كلمة المرور" : "Password"}
            </label>
            <input
              id="signin-password"
              type="password"
              autoComplete="current-password"
              required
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
            {loading ? (isRtl ? "جارٍ الدخول..." : "Signing in...") : isRtl ? "دخول" : "Sign In"}
          </button>
        </form>

        <p className="text-center text-xs text-dark-green/80">
          {isRtl ? "ليس لديك حساب؟ " : "Don't have an account? "}
          <Link href="/sign-up" className="font-bold text-primary-green hover:underline">
            {isRtl ? "إنشاء حساب جديد" : "Create Account"}
          </Link>
        </p>
      </div>
    </main>
  );
}
