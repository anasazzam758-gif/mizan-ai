"use client";

import { useState } from "react";
import { Flag, MessageSquareHeart, Mail, X, CheckCircle2, Info } from "lucide-react";
import { localizeApiError } from "@/lib/i18n/error-messages";
import type { ReportCategory, SubmissionType } from "@/lib/monitoring/user-reports";

interface Props {
  isOpen: boolean;
  isRtl: boolean;
  initialMode?: SubmissionType;
  defaultCategory?: ReportCategory;
  defaultFeature?: string;
  contextSnippet?: string | null;
  correlationId?: string | null;
  isAuthenticated?: boolean;
  onClose: () => void;
}

const FEEDBACK_OPTIONS: { value: ReportCategory; ar: string; en: string }[] = [
  { value: "general_feedback", ar: "ملاحظة عامة", en: "General feedback" },
  { value: "something_missing", ar: "طعام أو ميزة ناقصة", en: "Something is missing" },
  { value: "improvement", ar: "شيء يحتاج إلى تحسين", en: "Something should be improved" },
  { value: "something_incorrect", ar: "معلومة غير دقيقة", en: "Something is incorrect" },
  { value: "feature_suggestion", ar: "اقتراح ميزة جديدة", en: "Feature suggestion" },
  { value: "positive_experience", ar: "تجربة إيجابية", en: "Positive experience" },
  { value: "other", ar: "أخرى", en: "Other" },
];

const CONTACT_OPTIONS: { value: ReportCategory; ar: string; en: string }[] = [
  { value: "general_inquiry", ar: "استفسار عام", en: "General inquiry" },
  { value: "data_question", ar: "سؤال حول البيانات الغذائية", en: "Nutrition data question" },
  { value: "partnership", ar: "شراكة أو تعاون", en: "Partnership or collaboration" },
  { value: "support", ar: "دعم فني ومساعدة", en: "Support & help" },
  { value: "other", ar: "أخرى", en: "Other" },
];

const ERROR_OPTIONS: { value: ReportCategory; ar: string; en: string }[] = [
  { value: "application_error", ar: "خطأ في التطبيق", en: "Application error" },
  { value: "auth_error", ar: "خطأ في التسجيل أو الدخول", en: "Authentication error" },
  { value: "ai_assistant_error", ar: "خطأ في المساعد الذكي", en: "AI assistant error" },
  { value: "nutrition_calculation", ar: "مشكلة في الحسابات الغذائية", en: "Nutrition calculation issue" },
  { value: "meal_logging", ar: "مشكلة في تسجيل الوجبات", en: "Meal logging issue" },
  { value: "database_api_error", ar: "خطأ في البيانات أو الاتصال", en: "Database or API error" },
  { value: "ui_ux_issue", ar: "خلل في الواجهة أو الأزرار", en: "UI/UX issue" },
  { value: "performance_issue", ar: "بطء أو مشكلة في الأداء", en: "Performance issue" },
  { value: "other", ar: "أخرى", en: "Other" },
];

function getDefaultCategoryForMode(mode: SubmissionType, provided?: ReportCategory): ReportCategory {
  if (provided) return provided;
  if (mode === "feedback") return "general_feedback";
  if (mode === "contact") return "general_inquiry";
  return "application_error";
}

function getSafeBrowserSummary(): string {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent || "";
  const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua);
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua)
    ? "Chrome"
    : /Firefox\//i.test(ua)
    ? "Firefox"
    : /Safari\//i.test(ua)
    ? "Safari"
    : "Browser";
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad|iOS/i.test(ua)
    ? "iOS"
    : /Mac OS/i.test(ua)
    ? "macOS"
    : /Linux/i.test(ua)
    ? "Linux"
    : "OS";
  return `${browser} / ${os}${isMobile ? " (Mobile)" : " (Desktop)"}`;
}

export function ReportIssueModal({
  isOpen,
  isRtl,
  initialMode = "error_report",
  defaultCategory,
  defaultFeature,
  contextSnippet,
  correlationId,
  isAuthenticated = false,
  onClose,
}: Props) {
  const [mode, setMode] = useState<SubmissionType>(initialMode);
  const [category, setCategory] = useState<ReportCategory>(
    getDefaultCategoryForMode(initialMode, defaultCategory)
  );
  const [subject, setSubject] = useState("");
  const [feature, setFeature] = useState(defaultFeature || "");
  const [description, setDescription] = useState("");
  const [expectedBehavior, setExpectedBehavior] = useState("");
  const [actualBehavior, setActualBehavior] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);

  if (!isOpen) return null;

  function switchMode(next: SubmissionType) {
    setMode(next);
    setCategory(getDefaultCategoryForMode(next));
    setErrorMsg(null);
    setSubmittedCode(null);
  }

  const options =
    mode === "feedback"
      ? FEEDBACK_OPTIONS
      : mode === "contact"
      ? CONTACT_OPTIONS
      : ERROR_OPTIONS;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (description.trim().length < 10) {
      setErrorMsg(
        isRtl
          ? "يرجى كتابة رسالة واضحة (10 أحرف على الأقل)."
          : "Please enter a clear message (at least 10 characters)."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionType: mode,
          category,
          subject: subject.trim() || null,
          feature: feature.trim() || defaultFeature || null,
          pagePath: typeof window !== "undefined" ? window.location.pathname : "/",
          description: description.trim(),
          expectedBehavior: mode === "error_report" && expectedBehavior.trim() ? expectedBehavior.trim() : null,
          actualBehavior: mode === "error_report" && actualBehavior.trim() ? actualBehavior.trim() : null,
          appVersion: "2.0.0",
          browserInfo: getSafeBrowserSummary(),
          correlationId: correlationId || null,
          contactEmail: mode === "contact" && contactEmail.trim() ? contactEmail.trim() : null,
          contextSnippet: contextSnippet ? contextSnippet.slice(0, 500) : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(
          localizeApiError(
            data.errorCode,
            data.error,
            isRtl,
            "تعذر إرسال رسالتك حالياً. يرجى المحاولة مرة أخرى.",
            "Unable to submit right now. Please try again."
          )
        );
        return;
      }
      setSubmittedCode(String(data.reportCode || "REP-OK"));
      setSubject("");
      setDescription("");
      setExpectedBehavior("");
      setActualBehavior("");
    } catch {
      setErrorMsg(
        isRtl ? "تعذر الاتصال بالخادم حالياً." : "Network error while submitting."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-lg rounded-3xl border border-border-warm bg-white p-5 sm:p-6 shadow-xl space-y-4 my-auto">
        <div className="flex items-center justify-between gap-2">
          <h2 id="support-modal-title" className="text-base font-extrabold text-dark-green">
            {mode === "feedback"
              ? isRtl
                ? "شاركنا رأيك"
                : "Share Your Feedback"
              : mode === "contact"
              ? isRtl
                ? "تواصل مع فريق ميزانك"
                : "Contact Mizanak Team"
              : isRtl
              ? "الإبلاغ عن مشكلة"
              : "Report a Problem"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? "إغلاق النافذة" : "Close dialog"}
            className="rounded-lg p-1 text-dark-green/70 hover:bg-off-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher: Feedback | Contact Us | Report a Problem */}
        <div
          role="tablist"
          aria-label={isRtl ? "نوع التواصل" : "Support submission type"}
          className="grid grid-cols-3 gap-1.5 rounded-2xl bg-off-white p-1 border border-border-warm"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "feedback"}
            onClick={() => switchMode("feedback")}
            className={`flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
              mode === "feedback"
                ? "bg-white text-primary-green shadow-xs"
                : "text-dark-green/75 hover:text-dark-green"
            }`}
          >
            <MessageSquareHeart className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{isRtl ? "شاركنا رأيك" : "Feedback"}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "contact"}
            onClick={() => switchMode("contact")}
            className={`flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
              mode === "contact"
                ? "bg-white text-primary-green shadow-xs"
                : "text-dark-green/75 hover:text-dark-green"
            }`}
          >
            <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{isRtl ? "تواصل معنا" : "Contact Us"}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "error_report"}
            onClick={() => switchMode("error_report")}
            className={`flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
              mode === "error_report"
                ? "bg-white text-accent-orange-hover shadow-xs"
                : "text-dark-green/75 hover:text-dark-green"
            }`}
          >
            <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{isRtl ? "إبلاغ عن مشكلة" : "Report Bug"}</span>
          </button>
        </div>

        {submittedCode ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-2.5 rounded-2xl border border-primary-green/30 bg-primary-green/5 p-4 text-xs text-dark-green">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-primary-green mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-extrabold">
                  {mode === "feedback"
                    ? isRtl
                      ? "شكراً لمشاركة رأيك! وصلت ملاحظتك إلى فريق ميزانك."
                      : "Thank you for your feedback! It has been received by the Mizanak team."
                    : mode === "contact"
                    ? isRtl
                      ? "تم استلام رسالتك بنجاح وسنراجعها قريباً."
                      : "Your message has been received and our team will review it soon."
                    : isRtl
                    ? "تم تسجيل بلاغك بنجاح! شكراً لمساعدتنا في تحسين ميزانك."
                    : "Your problem report has been logged! Thank you for helping improve Mizanak."}
                </p>
                <p className="text-[11px] text-dark-green/75">
                  {isRtl ? "الرقم المرجعي: " : "Reference ID: "}
                  <span dir="ltr" className="inline-block font-mono font-bold text-primary-green">
                    {submittedCode}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-dark-green py-2.5 text-xs font-bold text-white hover:bg-primary-green cursor-pointer"
            >
              {isRtl ? "إغلاق" : "Done"}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="support-category" className="block text-xs font-bold text-dark-green mb-1">
                  {isRtl ? "التصنيف" : "Category"}
                </label>
                <select
                  id="support-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ReportCategory)}
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs font-semibold text-dark-green"
                >
                  {options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isRtl ? opt.ar : opt.en}
                    </option>
                  ))}
                </select>
              </div>

              {mode === "error_report" ? (
                <div>
                  <label htmlFor="support-feature" className="block text-xs font-bold text-dark-green mb-1">
                    {isRtl ? "الصفحة أو الميزة المتأثرة" : "Affected Page / Feature"}
                  </label>
                  <input
                    id="support-feature"
                    type="text"
                    maxLength={80}
                    value={feature}
                    onChange={(e) => setFeature(e.target.value)}
                    placeholder={isRtl ? "مثال: المحادثة، البروفايل، الوجبات" : "e.g., AI Chat, Profile, Meal Log"}
                    className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs text-dark-green outline-none focus:border-primary-green"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="support-subject" className="block text-xs font-bold text-dark-green mb-1">
                    {isRtl ? "الموضوع" : "Subject"}
                  </label>
                  <input
                    id="support-subject"
                    type="text"
                    maxLength={160}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={
                      mode === "feedback"
                        ? isRtl
                          ? "مثال: اقتراح إضافة أطباق جديدة"
                          : "e.g., Add more traditional dishes"
                        : isRtl
                        ? "مثال: استفسار حول قاعدة الأطعمة"
                        : "e.g., Question about nutrition data"
                    }
                    className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs text-dark-green outline-none focus:border-primary-green"
                  />
                </div>
              )}
            </div>

            {mode === "contact" && !isAuthenticated && (
              <div>
                <label htmlFor="support-email" className="block text-xs font-bold text-dark-green mb-1">
                  {isRtl ? "البريد الإلكتروني للرد (اختياري)" : "Reply Email (optional)"}
                </label>
                <input
                  id="support-email"
                  type="email"
                  maxLength={160}
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs text-dark-green outline-none focus:border-primary-green"
                />
              </div>
            )}

            <div>
              <label htmlFor="support-desc" className="block text-xs font-bold text-dark-green mb-1">
                {mode === "error_report"
                  ? isRtl
                    ? "ماذا حدث؟"
                    : "What happened?"
                  : isRtl
                  ? "الرسالة"
                  : "Your Message"}
              </label>
              <textarea
                id="support-desc"
                rows={3}
                maxLength={1500}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  mode === "error_report"
                    ? isRtl
                      ? "اشرح الخطأ أو السلوك غير المتوقع (لا تكتب كلمة مرورك أو أي بيانات سرية)..."
                      : "Describe the problem (never include passwords or private tokens)..."
                    : isRtl
                    ? "اكتب ملاحظتك أو اقتراحك لفريق ميزانك..."
                    : "Share your thoughts, suggestion, or message with the Mizanak team..."
                }
                className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs text-dark-green outline-none focus:border-primary-green"
              />
            </div>

            {mode === "error_report" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="support-expected" className="block text-xs font-bold text-dark-green mb-1">
                    {isRtl ? "ما الذي توقعت حدوثه؟ (اختياري)" : "Expected behavior (optional)"}
                  </label>
                  <input
                    id="support-expected"
                    type="text"
                    maxLength={600}
                    value={expectedBehavior}
                    onChange={(e) => setExpectedBehavior(e.target.value)}
                    placeholder={isRtl ? "مثال: حفظ الوجبة وتحديث السعرات" : "e.g., Meal saves and totals update"}
                    className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs text-dark-green outline-none focus:border-primary-green"
                  />
                </div>
                <div>
                  <label htmlFor="support-actual" className="block text-xs font-bold text-dark-green mb-1">
                    {isRtl ? "ما الذي حدث فعلاً؟ (اختياري)" : "Actual behavior (optional)"}
                  </label>
                  <input
                    id="support-actual"
                    type="text"
                    maxLength={600}
                    value={actualBehavior}
                    onChange={(e) => setActualBehavior(e.target.value)}
                    placeholder={isRtl ? "مثال: ظهرت رسالة خطأ" : "e.g., An error message appeared"}
                    className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs text-dark-green outline-none focus:border-primary-green"
                  />
                </div>
              </div>
            )}

            <p className="flex items-start gap-1.5 rounded-xl bg-off-white px-3 py-2 text-[11px] text-dark-green/75">
              <Info className="h-3.5 w-3.5 shrink-0 text-primary-green mt-0.5" aria-hidden="true" />
              <span>
                {mode === "error_report"
                  ? isRtl
                    ? "نحفظ تلقائياً اسم الصفحة، نسخة التطبيق، ونوع المتصفح فقط للمساعدة في الإصلاح — بدون كلمات مرور أو بيانات خاصة."
                    : "We automatically attach only the current route, app version, and browser summary to help diagnose—never passwords or tokens."
                  : isAuthenticated
                  ? isRtl
                    ? "سيتم ربط رسالتك بحسابك لمساعدتنا في المتابعة. يمكنك أيضاً الإبلاغ كمجهول عند تسجيل الخروج."
                    : "Your submission is associated with your account for review. Guest submissions remain anonymous."
                  : isRtl
                  ? "أنت ترسل كضيف بشكل مجهول دون جمع أي بيانات شخصية غير مطلوبة."
                  : "You are submitting anonymously as a guest without collecting private data."}
              </span>
            </p>

            {errorMsg && (
              <p role="alert" className="text-xs font-bold text-red-700">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border-warm bg-white px-4 py-2 text-xs font-semibold text-dark-green hover:bg-off-white cursor-pointer"
              >
                {isRtl ? "إلغاء" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-accent-orange px-4 py-2 text-xs font-bold text-white hover:bg-accent-orange-hover disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? "..."
                  : mode === "feedback"
                  ? isRtl
                    ? "إرسال الرأي"
                    : "Send Feedback"
                  : mode === "contact"
                  ? isRtl
                    ? "إرسال الرسالة"
                    : "Send Message"
                  : isRtl
                  ? "إرسال البلاغ"
                  : "Submit Report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
