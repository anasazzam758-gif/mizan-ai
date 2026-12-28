"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";

function mapOAuthError(code: string, isRtl: boolean): string {
  switch (code) {
    case "oauth_cancelled":
      return isRtl
        ? "تم إلغاء تسجيل الدخول عبر Google."
        : "Google sign-in was cancelled.";
    case "oauth_state":
      return isRtl
        ? "انتهت صلاحية جلسة Google أو لم تُحفظ ملفات الارتباط. يرجى المحاولة مجدداً."
        : "Your Google sign-in session expired or cookies were blocked. Please try again.";
    case "unverified_email":
      return isRtl
        ? "بريدك الإلكتروني في حساب Google غير موثّق. يرجى توثيقه أولاً ثم المحاولة مجدداً."
        : "Your Google account email is not verified. Please verify it and try again.";
    case "oauth_conflict":
      return isRtl
        ? "هذا البريد مرتبط بحساب Google مختلف. يرجى تسجيل الدخول بالبريد الإلكتروني وكلمة المرور."
        : "This email is already linked to a different Google account. Please sign in with email and password.";
    case "oauth_config":
    case "oauth_token":
    case "oauth_profile":
      return isRtl
        ? "خدمة تسجيل الدخول عبر Google غير متاحة مؤقتاً. يرجى المحاولة مجدداً أو الدخول بالبريد الإلكتروني."
        : "Google sign-in is temporarily unavailable. Please try again or sign in with email.";
    default:
      return isRtl
        ? "تعذر إكمال تسجيل الدخول عبر Google. يرجى المحاولة مرة أخرى."
        : "Google sign-in could not be completed. Please try again.";
  }
}

function mapSignInError(
  errorCode: string | undefined,
  fallbackError: string | undefined,
  isRtl: boolean
): string {
  switch (errorCode) {
    case "INVALID_CREDENTIALS":
      return isRtl
        ? "البريد الإلكتروني أو كلمة المرور غير صحيحة. يرجى التحقق والمحاولة مرة أخرى."
        : "Invalid email or password. Please check your credentials and try again.";
    case "RATE_LIMITED":
      return isRtl
        ? "عدد محاولات الدخول كثير جداً. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً."
        : "Too many login attempts. Please wait a few minutes and try again.";
    case "INVALID_ORIGIN":
      return isRtl
        ? "تم رفض الطلب لأسباب أمنية. يرجى تحديث الصفحة والمحاولة مجدداً."
        : "Request blocked for security reasons. Please refresh the page and try again.";
    case "SIGN_IN_FAILED":
      return isRtl
        ? "تعذر إكمال تسجيل الدخول حالياً بسبب خطأ مؤقت في الخادم. يرجى المحاولة بعد قليل."
        : "Sign-in could not be completed due to a temporary server issue. Please try again shortly.";
    default:
      return (
        fallbackError ||
        (isRtl ? "تعذر تسجيل الدخول. يرجى المحاولة مرة أخرى." : "Sign in failed. Please try again.")
      );
  }
}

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
      setError(mapOAuthError(oauthErr, isRtl));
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(mapSignInError(data.errorCode, data.error, isRtl));
        return;
      }
      const isAdmin = data.user?.role === "SUPER_ADMIN" || data.user?.role === "ADMIN";
      router.push(isAdmin ? "/admin" : "/");
      router.refresh();
    } catch {
      setError(
        isRtl
          ? "تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى."
          : "Network error. Please check your connection and try again."
      );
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
            {isRtl ? "تسجيل الدخول إلى ميزانك" : "Sign in to Mizanak"}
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
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-800">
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
