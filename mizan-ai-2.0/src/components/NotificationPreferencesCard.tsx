"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Smartphone, CheckCircle2, Info } from "lucide-react";

interface PrefsState {
  inAppEnabled: boolean;
  pushEnabled: boolean;
  language: "ar" | "en";
  quietHoursStart: number;
  quietHoursEnd: number;
  maxDailyNotifications: number;
  minHoursBetweenNotifications: number;
  preferredBreakfastHour: number;
  preferredLunchHour: number;
  preferredDinnerHour: number;
  motivationalEnabled: boolean;
  weeklySummaryEnabled: boolean;
  exerciseRemindersEnabled: boolean;
  mealRemindersEnabled: boolean;
  disabledCategories: string[];
}

const DEFAULT_PREFS: PrefsState = {
  inAppEnabled: true,
  pushEnabled: false,
  language: "ar",
  quietHoursStart: 22,
  quietHoursEnd: 8,
  maxDailyNotifications: 3,
  minHoursBetweenNotifications: 3,
  preferredBreakfastHour: 9,
  preferredLunchHour: 14,
  preferredDinnerHour: 20,
  motivationalEnabled: true,
  weeklySummaryEnabled: true,
  exerciseRemindersEnabled: true,
  mealRemindersEnabled: true,
  disabledCategories: [],
};

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationPreferencesCard({
  isRtl,
  locale,
}: {
  isRtl: boolean;
  locale: "ar" | "en";
}) {
  const [prefs, setPrefs] = useState<PrefsState>(DEFAULT_PREFS);
  const [pushConfigured, setPushConfigured] = useState(false);
  const [pushLoaded, setPushLoaded] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [activeSubs, setActiveSubs] = useState(0);
  const [browserPermission, setBrowserPermission] = useState<string>("default");
  const [pushSupported, setPushSupported] = useState(false);
  const [isIosBrowser, setIsIosBrowser] = useState(false);
  const [isStandalonePwa, setIsStandalonePwa] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [pushErrorMsg, setPushErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setPushSupported(supported);
    if (typeof window !== "undefined" && "Notification" in window) {
      setBrowserPermission(Notification.permission);
    }
    if (typeof navigator !== "undefined") {
      setIsIosBrowser(/iphone|ipad|ipod/i.test(navigator.userAgent));
      const standalone =
        window.matchMedia?.("(display-mode: standalone)").matches ||
        Boolean((navigator as unknown as { standalone?: boolean }).standalone);
      setIsStandalonePwa(standalone);
    }

    Promise.all([
      fetch("/api/notifications/preferences").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/notifications/push").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([pData, pushData]) => {
        if (pData?.preferences) setPrefs(pData.preferences);
        if (pushData) {
          setPushConfigured(Boolean(pushData.pushConfigured));
          setVapidPublicKey(pushData.vapidPublicKey || null);
          setActiveSubs(Number(pushData.activeCount || 0));
        }
        setPushLoaded(true);
      })
      .catch(() => {
        setPushLoaded(true);
      });
  }, []);

  async function savePreferences(nextPrefs: PrefsState) {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...nextPrefs, language: locale }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setErrorMsg(
          d.error ||
            (isRtl ? "تعذر حفظ تفضيلات الإشعارات." : "Failed to save notification preferences.")
        );
      } else {
        const d = await res.json();
        if (d.preferences) setPrefs(d.preferences);
        setStatusMsg(
          isRtl
            ? "تم حفظ إعدادات الإشعارات الذكية بنجاح!"
            : "Smart notification preferences saved!"
        );
      }
    } catch {
      setErrorMsg(isRtl ? "خطأ في الاتصال أثناء الحفظ." : "Connection error while saving.");
    } finally {
      setSaving(false);
    }
  }

  async function handleEnablePush() {
    setPushErrorMsg(null);
    setPushStatusMsg(null);
    setErrorMsg(null);
    setStatusMsg(null);

    if (!pushSupported) {
      setPushErrorMsg(
        isRtl
          ? "هذا المتصفح لا يدعم إشعارات الدفع. ستستمر إشعارات الجرس داخل ميزانك بالعمل تلقائياً."
          : "This browser does not support Web Push. In-app bell notifications will continue working automatically."
      );
      return;
    }
    if (browserPermission === "denied") {
      setPushErrorMsg(
        isRtl
          ? "تم رفض إذن الإشعارات في إعدادات المتصفح مسبقاً. يمكنك تفعيلها من إعدادات الموقع في المتصفح."
          : "Notification permission was denied in browser settings. You can enable it in your browser site settings."
      );
      return;
    }

    setPushBusy(true);
    try {
      // Ensure we have latest server VAPID status if user clicked quickly before mount fetch completed
      let effectiveConfigured = pushConfigured;
      let effectiveKey = vapidPublicKey;
      if (!pushLoaded || !effectiveKey) {
        const checkRes = await fetch("/api/notifications/push").catch(() => null);
        if (checkRes?.ok) {
          const checkData = await checkRes.json().catch(() => null);
          if (checkData) {
            effectiveConfigured = Boolean(checkData.pushConfigured);
            effectiveKey = checkData.vapidPublicKey || null;
            setPushConfigured(effectiveConfigured);
            setVapidPublicKey(effectiveKey);
            setPushLoaded(true);
          }
        }
      }

      if (!effectiveConfigured || !effectiveKey) {
        setPushErrorMsg(
          isRtl
            ? "إشعارات الهاتف الخارجية غير مفعّلة على الخادم بعد (مفاتيح VAPID غير مضافة في Vercel). إشعارات الجرس داخل التطبيق تعمل بشكل كامل الآن."
            : "External device Web Push keys (VAPID) are not configured on the server yet. In-app bell notifications are fully active."
        );
        return;
      }

      const permission = await Notification.requestPermission();
      setBrowserPermission(permission);
      if (permission !== "granted") {
        setPushErrorMsg(
          isRtl
            ? "لم يتم منح إذن الإشعارات. لن نطلب الإذن مرة أخرى—وستبقى الإشعارات داخل التطبيق متاحة."
            : "Permission was not granted. We won't ask again—in-app notifications remain available."
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      // Guard serviceWorker.ready with a 6s timeout so mobile browsers never hang indefinitely
      const activeReg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<ServiceWorkerRegistration>((resolve) => setTimeout(() => resolve(reg), 6000)),
      ]);

      const existingSub = await activeReg.pushManager.getSubscription();
      const appServerKey = urlBase64ToUint8Array(effectiveKey);
      // Always unsubscribe stale browser subscriptions (e.g., created under an older VAPID key)
      // so the device registers cleanly against the server's active VAPID_PUBLIC_KEY.
      if (existingSub) {
        await existingSub.unsubscribe().catch(() => {});
      }
      const sub = await activeReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
      const jsonSub = sub.toJSON();
      if (!jsonSub.endpoint || !jsonSub.keys?.p256dh || !jsonSub.keys?.auth) {
        throw new Error("Incomplete push subscription keys.");
      }

      const res = await fetch("/api/notifications/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: jsonSub.endpoint,
          keys: {
            p256dh: jsonSub.keys.p256dh,
            auth: jsonSub.keys.auth,
          },
        }),
      });
      if (!res.ok) throw new Error("Failed to register subscription on server.");

      setActiveSubs((c) => Math.max(1, c + 1));
      setPrefs((p) => ({ ...p, pushEnabled: true }));
      setPushStatusMsg(
        isRtl
          ? "تم تفعيل إشعارات الجهاز بنجاح! يمكنك تجربة زر «أرسل إشعاراً تجريبياً» الآن."
          : "Device push notifications enabled! Try «Send Test Push» below right now."
      );
    } catch {
      setPushErrorMsg(
        isRtl
          ? "تعذر تفعيل إشعارات الجهاز على هذا المتصفح حالياً. تأكد من فتح الموقع بـ HTTPS وأن المتصفح يسمح بالإشعارات."
          : "Could not enable device push on this browser right now. Ensure HTTPS is active and notifications are allowed."
      );
    } finally {
      setPushBusy(false);
    }
  }

  async function handleSendTestPush() {
    setTestingPush(true);
    setPushErrorMsg(null);
    setPushStatusMsg(null);
    try {
      const res = await fetch("/api/notifications/push", { method: "PUT" });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        setPushStatusMsg(
          isRtl
            ? "تم إرسال إشعار تجريبي إلى جهازك الآن! سيظهر لك حتى لو خرجت من الموقع."
            : "Test push sent to your device! It will appear even if you leave the site."
        );
      } else {
        setPushErrorMsg(
          d.error ||
            (isRtl
              ? "تعذر إرسال الإشعار التجريبي حالياً."
              : "Could not send test push right now.")
        );
      }
    } catch {
      setPushErrorMsg(isRtl ? "خطأ في الاتصال أثناء إرسال الإشعار." : "Connection error while sending test push.");
    } finally {
      setTestingPush(false);
    }
  }

  async function handleDisablePush() {
    setPushBusy(true);
    setPushErrorMsg(null);
    setPushStatusMsg(null);
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          await fetch("/api/notifications/push", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          });
          await sub.unsubscribe().catch(() => {});
        } else {
          await fetch("/api/notifications/push", { method: "DELETE" });
        }
      } else {
        await fetch("/api/notifications/push", { method: "DELETE" });
      }
      await savePreferences({ ...prefs, pushEnabled: false });
      setActiveSubs(0);
      setPushStatusMsg(isRtl ? "تم إيقاف إشعارات الجهاز." : "Device push notifications disabled.");
    } finally {
      setPushBusy(false);
    }
  }

  const toggleCategory = (cat: string) => {
    setPrefs((p) => {
      const exists = p.disabledCategories.includes(cat);
      return {
        ...p,
        disabledCategories: exists
          ? p.disabledCategories.filter((c) => c !== cat)
          : [...p.disabledCategories, cat],
      };
    });
  };

  return (
    <section
      id="notifications"
      className="rounded-3xl border border-border-warm bg-white p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-dark-green">
            <Bell className="h-4 w-4 text-accent-orange" aria-hidden="true" />
            {isRtl ? "الإشعارات الذكية وإشعارات الهاتف" : "Smart & Mobile Push Notifications"}
          </h2>
          <p className="mt-1 text-xs text-dark-green/75">
            {isRtl
              ? "إشعارات ذكية ومخصصة حسب وجباتك ونشاطك الفعلي—بدون إزعاج وباحترام كامل لساعات الهدوء."
              : "Personalized notifications grounded in your real meals and activity—never spammy, always honoring quiet hours."}
          </p>
        </div>
      </div>

      {/* Mobile / Browser Web Push Opt-In Box */}
      <div className="rounded-2xl border border-border-warm bg-off-white/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Smartphone className="mt-0.5 h-4 w-4 text-primary-green shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs font-extrabold text-dark-green">
                {isRtl ? "إشعارات الدفع على الهاتف والمتصفح (Web Push)" : "Mobile & Browser Push Notifications"}
              </p>
              <p className="mt-0.5 text-[11px] text-dark-green/75">
                {isRtl
                  ? "احصل على تذكيرات لطيفة وإنجازاتك اليومية حتى عندما يكون ميزانك مغلقاً (دون إظهار تفاصيل حساسة على شاشة القفل)."
                  : "Receive supportive reminders and milestones even when Mizanak is closed (with privacy-safe lock-screen text)."}
              </p>
            </div>
          </div>
          {prefs.pushEnabled && activeSubs > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSendTestPush}
                disabled={testingPush || pushBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent-orange px-3.5 py-2 text-xs font-bold text-white hover:bg-accent-orange-hover transition cursor-pointer disabled:opacity-50"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                {testingPush
                  ? isRtl
                    ? "جاري الإرسال..."
                    : "Sending..."
                  : isRtl
                  ? "أرسل إشعاراً تجريبياً لجهازي"
                  : "Send Test Push"}
              </button>
              <button
                type="button"
                onClick={handleDisablePush}
                disabled={pushBusy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-white px-3.5 py-2 text-xs font-bold text-dark-green hover:bg-red-50 hover:text-red-700 transition cursor-pointer disabled:opacity-50"
              >
                <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                {isRtl ? "إيقاف إشعارات الجهاز" : "Disable Device Push"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleEnablePush}
              disabled={pushBusy || browserPermission === "denied"}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary-green px-3.5 py-2 text-xs font-bold text-white hover:bg-dark-green transition cursor-pointer disabled:opacity-50"
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              {pushBusy
                ? isRtl
                  ? "جاري التفعيل..."
                  : "Enabling..."
                : browserPermission === "denied"
                ? isRtl
                  ? "الإذن مرفوض بالمتصفح"
                  : "Permission Denied"
                : isRtl
                ? "تفعيل إشعارات الجهاز"
                : "Enable Device Push"}
            </button>
          )}
        </div>

        {/* Immediate inline feedback right inside the Push box (visible right under the button on mobile!) */}
        {pushStatusMsg && (
          <p role="status" className="flex items-start gap-1.5 rounded-xl border border-primary-green/30 bg-emerald-50 px-3 py-2 text-xs font-bold text-primary-green">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{pushStatusMsg}</span>
          </p>
        )}
        {pushErrorMsg && (
          <p role="alert" className="flex items-start gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{pushErrorMsg}</span>
          </p>
        )}

        {isIosBrowser && !isStandalonePwa && (
          <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isRtl
                ? "على أجهزة iPhone / iPad (iOS 16.4+): أضف «ميزانك» إلى الشاشة الرئيسية (Add to Home Screen) أولاً لتفعيل إشعارات الدفع. الإشعارات داخل التطبيق تعمل فوراً."
                : "On iPhone / iPad (iOS 16.4+): tap Share → Add to Home Screen first to enable Web Push. In-app notifications already work."}
            </span>
          </p>
        )}
      </div>

      {/* Main toggles */}
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          {
            key: "inAppEnabled" as const,
            ar: "الإشعارات داخل التطبيق (الجرس)",
            en: "In-app notifications (Bell Center)",
          },
          {
            key: "mealRemindersEnabled" as const,
            ar: "تذكيرات الوجبات الذكية",
            en: "Smart meal reminders",
          },
          {
            key: "exerciseRemindersEnabled" as const,
            ar: "تذكيرات النشاط والتمارين",
            en: "Exercise & activity nudges",
          },
          {
            key: "weeklySummaryEnabled" as const,
            ar: "ملخص السلوك الأسبوعي",
            en: "Weekly progress intelligence",
          },
          {
            key: "motivationalEnabled" as const,
            ar: "الرسائل التحفيزية والإنجازات",
            en: "Motivational & achievement messages",
          },
        ].map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between gap-3 rounded-xl border border-border-warm bg-off-white/40 px-3.5 py-2.5 text-xs font-bold text-dark-green cursor-pointer"
          >
            <span>{isRtl ? item.ar : item.en}</span>
            <input
              type="checkbox"
              checked={prefs[item.key]}
              onChange={(e) => setPrefs((p) => ({ ...p, [item.key]: e.target.checked }))}
              className="h-4 w-4 accent-primary-green cursor-pointer"
            />
          </label>
        ))}
      </div>

      {/* Granular category opt-out pills */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-dark-green">
          {isRtl ? "فئات الإشعارات المفعّلة:" : "Active notification categories:"}
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            { id: "protein_goal", ar: "هدف البروتين", en: "Protein Goal" },
            { id: "calorie_goal", ar: "هدف السعرات", en: "Calorie Goal" },
            { id: "nutrition_progress", ar: "تقدّم التغذية", en: "Nutrition Progress" },
            { id: "achievement", ar: "الإنجازات", en: "Achievements" },
            { id: "inactivity_reengagement", ar: "المتابعة بعد الغياب", en: "Gentle Check-ins" },
          ].map((cat) => {
            const enabled = !prefs.disabledCategories.includes(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => toggleCategory(cat.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                  enabled
                    ? "border-primary-green bg-primary-green/10 text-primary-green"
                    : "border-border-warm bg-off-white text-dark-green/60 line-through"
                }`}
              >
                {isRtl ? cat.ar : cat.en}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet Hours, Daily Limit & Preferred Meal Times */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="notif-quiet-start" className="block text-xs font-bold mb-1">
            {isRtl ? "بداية ساعات الهدوء (ساعة)" : "Quiet Hours Start (0–23)"}
          </label>
          <input
            id="notif-quiet-start"
            type="number"
            min={0}
            max={23}
            value={prefs.quietHoursStart}
            onChange={(e) =>
              setPrefs((p) => ({
                ...p,
                quietHoursStart: Math.min(23, Math.max(0, Number(e.target.value) || 0)),
              }))
            }
            className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="notif-quiet-end" className="block text-xs font-bold mb-1">
            {isRtl ? "نهاية ساعات الهدوء (ساعة)" : "Quiet Hours End (0–23)"}
          </label>
          <input
            id="notif-quiet-end"
            type="number"
            min={0}
            max={23}
            value={prefs.quietHoursEnd}
            onChange={(e) =>
              setPrefs((p) => ({
                ...p,
                quietHoursEnd: Math.min(23, Math.max(0, Number(e.target.value) || 0)),
              }))
            }
            className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="notif-max-daily" className="block text-xs font-bold mb-1">
            {isRtl ? "الحد الأقصى يومياً (1–6)" : "Max Notifications / Day (1–6)"}
          </label>
          <input
            id="notif-max-daily"
            type="number"
            min={1}
            max={6}
            value={prefs.maxDailyNotifications}
            onChange={(e) =>
              setPrefs((p) => ({
                ...p,
                maxDailyNotifications: Math.min(6, Math.max(1, Number(e.target.value) || 1)),
              }))
            }
            className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="notif-breakfast-hr" className="block text-xs font-bold mb-1">
            {isRtl ? "وقت الفطور المفضّل (ساعة)" : "Preferred Breakfast Hour"}
          </label>
          <input
            id="notif-breakfast-hr"
            type="number"
            min={5}
            max={12}
            value={prefs.preferredBreakfastHour}
            onChange={(e) =>
              setPrefs((p) => ({
                ...p,
                preferredBreakfastHour: Math.min(12, Math.max(5, Number(e.target.value) || 9)),
              }))
            }
            className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="notif-lunch-hr" className="block text-xs font-bold mb-1">
            {isRtl ? "وقت الغداء المفضّل (ساعة)" : "Preferred Lunch Hour"}
          </label>
          <input
            id="notif-lunch-hr"
            type="number"
            min={11}
            max={17}
            value={prefs.preferredLunchHour}
            onChange={(e) =>
              setPrefs((p) => ({
                ...p,
                preferredLunchHour: Math.min(17, Math.max(11, Number(e.target.value) || 14)),
              }))
            }
            className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="notif-dinner-hr" className="block text-xs font-bold mb-1">
            {isRtl ? "وقت العشاء المفضّل (ساعة)" : "Preferred Dinner Hour"}
          </label>
          <input
            id="notif-dinner-hr"
            type="number"
            min={17}
            max={22}
            value={prefs.preferredDinnerHour}
            onChange={(e) =>
              setPrefs((p) => ({
                ...p,
                preferredDinnerHour: Math.min(22, Math.max(17, Number(e.target.value) || 20)),
              }))
            }
            className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-sm tabular-nums"
          />
        </div>
      </div>

      {statusMsg && (
        <p className="flex items-center gap-1.5 text-xs font-bold text-primary-green">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="text-xs font-bold text-red-700">
          {errorMsg}
        </p>
      )}

      <button
        type="button"
        disabled={saving}
        onClick={() => savePreferences(prefs)}
        className="rounded-xl bg-dark-green px-5 py-2.5 text-xs font-bold text-white hover:bg-primary-green transition cursor-pointer disabled:opacity-50"
      >
        {saving
          ? isRtl
            ? "جاري الحفظ..."
            : "Saving..."
          : isRtl
          ? "حفظ إعدادات الإشعارات"
          : "Save Notification Preferences"}
      </button>
    </section>
  );
}
