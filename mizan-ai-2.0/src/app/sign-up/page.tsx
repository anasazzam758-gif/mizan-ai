"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";

function mapSignUpError(
  errorCode: string | undefined,
  fallbackError: string | undefined,
  isRtl: boolean
): string {
  switch (errorCode) {
    case "EMAIL_EXISTS":
      return isRtl
        ? "تعذر إنشاء الحساب بهذه البيانات — إذا كان لديك حساب بالفعل بهذا البريد، يرجى تسجيل الدخول."
        : "Unable to create account with these details. If you already have an account, please sign in.";
    case "WEAK_PASSWORD":
      return isRtl
        ? "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل وتشمل حرفاً ورقماً."
        : "Password must be at least 8 characters and include a letter and a number.";
    case "INVALID_INPUT":
    case "INVALID_PAYLOAD":
      return isRtl
        ? "يرجى إدخال اسم وبريد إلكتروني صالحين وكلمة مرور من 8 أحرف تشمل حرفاً ورقماً."
        : "Please provide a valid name, email, and password (8+ chars with a letter and number).";
    case "RATE_LIMITED":
      return isRtl
        ? "عدد محاولات التسجيل كثير جداً. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً."
        : "Too many sign-up attempts. Please wait a few minutes and try again.";
    case "INVALID_ORIGIN":
      return isRtl
        ? "تم رفض الطلب لأسباب أمنية. يرجى تحديث الصفحة والمحاولة مرة أخرى."
        : "Request blocked for security reasons. Please refresh the page and try again.";
    case "SESSION_FAILED":
      return isRtl
        ? "تعذر إكمال جلسة الدخول بعد إنشاء الحساب. يرجى المحاولة مرة أخرى."
        : "Could not complete sign-in. Please try again.";
    case "REGISTRATION_FAILED":
      return isRtl
        ? "تعذر إنشاء الحساب حالياً بسبب خطأ مؤقت في الخادم. يرجى المحاولة بعد قليل."
        : "Registration could not be completed due to a temporary server issue. Please try again shortly.";
    default:
      return (
        fallbackError ||
        (isRtl ? "تعذر إنشاء الحساب. يرجى المحاولة مرة أخرى." : "Sign up failed. Please try again.")
      );
  }
}

export default function SignUpPage() {
  const { isRtl } = useLocale();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showSignInHint, setShowSignInHint] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setShowSignInHint(false);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/sign-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.errorCode === "EMAIL_EXISTS" || res.status === 409) {
          setShowSignInHint(true);
        }
        setError(mapSignUpError(data.errorCode, data.error, isRtl));
        return;
      }
      router.push("/");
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
            {isRtl ? "إنشاء حساب في ميزانك" : "Create your Mizanak account"}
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
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-800 space-y-1.5"
            >
              <p>{error}</p>
              {showSignInHint && (
                <Link href="/sign-in" className="inline-block font-bold text-primary-green underline">
                  {isRtl ? "الانتقال إلى تسجيل الدخول ←" : "Go to Sign In →"}
                </Link>
              )}
            </div>
          )}
          <div>
            <label htmlFor="signup-name" className="block text-xs font-bold text-dark-green mb-1">
              {isRtl ? "الاسم" : "Name"}
            </label>
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-border-warm bg-off-white px-3.5 py-2.5 text-sm outline-none focus:border-primary-green"
            />
          </div>
          <div>
            <label htmlFor="signup-email" className="block text-xs font-bold text-dark-green mb-1">
              {isRtl ? "البريد الإلكتروني" : "Email"}
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-border-warm bg-off-white px-3.5 py-2.5 text-sm outline-none focus:border-primary-green"
            />
          </div>
          <div>
            <label htmlFor="signup-password" className="block text-xs font-bold text-dark-green mb-1">
              {isRtl ? "كلمة المرور (8 أحرف تشمل حرفاً ورقماً)" : "Password (8+ chars, letter & number)"}
            </label>
            <input
              id="signup-password"
              type="password"
              autoComplete="new-password"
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

        <p className="text-center text-xs text-dark-green/80">
          {isRtl ? "لديك حساب بالفعل؟ " : "Already have an account? "}
          <Link href="/sign-in" className="font-bold text-primary-green hover:underline">
            {isRtl ? "تسجيل الدخول" : "Sign In"}
          </Link>
        </p>
      </div>
    </main>
  );
}
