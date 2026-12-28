/**
 * Maps structured API errorCode values to clear localized Arabic/English messages
 * so Arabic RTL users never see raw English backend error strings.
 */
const ERROR_CODE_MAP: Record<string, { ar: string; en: string }> = {
  INVALID_ORIGIN: {
    ar: "تعذر التحقق من مصدر الطلب. يرجى تحديث الصفحة والمحاولة مرة أخرى.",
    en: "Unable to verify request origin. Please refresh and try again.",
  },
  UNAUTHORIZED: {
    ar: "يرجى تسجيل الدخول أولاً للمتابعة.",
    en: "Please sign in first to continue.",
  },
  RATE_LIMITED: {
    ar: "تم إرسال طلبات كثيرة خلال وقت قصير. يرجى الانتظار قليلاً ثم المحاولة.",
    en: "Too many requests. Please wait a moment and try again.",
  },
  INVALID_PROFILE_VALUES: {
    ar: "يرجى التحقق من القيم المدخلة في الملف (العمر، الطول، الوزن، أو ساعات النوم).",
    en: "Please check your profile values (age, height, weight, or sleep hours).",
  },
  PROFILE_SAVE_FAILED: {
    ar: "تعذر حفظ بيانات الملف حالياً. يرجى المحاولة مرة أخرى بعد لحظات.",
    en: "Could not save your profile right now. Please try again in a moment.",
  },
  PROFILE_DELETE_FAILED: {
    ar: "تعذر حذف الحساب حالياً. يرجى المحاولة مرة أخرى.",
    en: "Could not delete your account right now. Please try again.",
  },
  CHAT_ROUTE_EXCEPTION: {
    ar: "تعذّر معالجة رسالة المحادثة حالياً. يرجى المحاولة مرة أخرى.",
    en: "Failed to process chat request. Please try again.",
  },
  MEAL_LOG_FAILED: {
    ar: "تعذر حفظ الوجبة حالياً. يرجى المحاولة مرة أخرى.",
    en: "Failed to save meal. Please retry.",
  },
  ACTIVITY_UPDATE_FAILED: {
    ar: "تعذر تحديث النشاط اليومي حالياً. يرجى المحاولة مرة أخرى.",
    en: "Failed to update daily activity. Please retry.",
  },
  REPORT_DUPLICATE: {
    ar: "تم استلام هذا البلاغ مسبقاً خلال الدقائق الأخيرة. شكراً لتعاونك!",
    en: "This report was already received recently. Thank you!",
  },
  REPORT_INVALID: {
    ar: "يرجى كتابة وصف واضح للمشكلة (10 أحرف على الأقل).",
    en: "Please provide a clear description of the issue (at least 10 characters).",
  },
  REPORT_FAILED: {
    ar: "تعذر إرسال البلاغ حالياً. يرجى المحاولة لاحقاً.",
    en: "Unable to submit your report right now. Please try again later.",
  },
};

export function localizeApiError(
  errorCode: unknown,
  rawError: unknown,
  isRtl: boolean,
  fallbackAr: string,
  fallbackEn: string
): string {
  if (typeof errorCode === "string" && ERROR_CODE_MAP[errorCode]) {
    return isRtl ? ERROR_CODE_MAP[errorCode].ar : ERROR_CODE_MAP[errorCode].en;
  }

  if (typeof rawError === "string" && rawError.trim().length > 0) {
    // If Arabic UI and server returned raw English error, prefer clean Arabic fallback
    const hasArabic = /[\u0600-\u06FF]/.test(rawError);
    if (isRtl && !hasArabic) {
      if (/invalid origin/i.test(rawError)) return ERROR_CODE_MAP.INVALID_ORIGIN.ar;
      if (/unauthorized/i.test(rawError)) return ERROR_CODE_MAP.UNAUTHORIZED.ar;
      if (/too many|rate limit/i.test(rawError)) return ERROR_CODE_MAP.RATE_LIMITED.ar;
      return fallbackAr;
    }
    return rawError;
  }

  return isRtl ? fallbackAr : fallbackEn;
}
