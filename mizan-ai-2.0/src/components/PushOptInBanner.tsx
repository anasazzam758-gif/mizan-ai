"use client";

import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";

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

const DISMISS_KEY = "mizan_push_prompt_dismissed";

export function PushOptInBanner({
  isRtl,
  authenticated,
}: {
  isRtl: boolean;
  authenticated: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!authenticated || typeof window === "undefined") return;
    if (localStorage.getItem(DISMISS_KEY) === "1") return;
    const supported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    if (!supported) return;
    if (Notification.permission !== "default") return;

    fetch("/api/notifications/push")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.pushConfigured && data?.vapidPublicKey && Number(data.activeCount || 0) === 0) {
          setVapidPublicKey(data.vapidPublicKey);
          setVisible(true);
        }
      })
      .catch(() => {});
  }, [authenticated]);

  if (!visible || !vapidPublicKey) return null;

  function handleDismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore storage errors
    }
    setVisible(false);
  }

  async function handleAllow() {
    if (!vapidPublicKey) return;
    setBusy(true);
    setFeedback(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        handleDismiss();
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
      const jsonSub = sub.toJSON();
      if (!jsonSub.endpoint || !jsonSub.keys?.p256dh || !jsonSub.keys?.auth) {
        throw new Error("Incomplete push keys");
      }

      const saveRes = await fetch("/api/notifications/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: jsonSub.endpoint,
          keys: { p256dh: jsonSub.keys.p256dh, auth: jsonSub.keys.auth },
        }),
      });
      if (!saveRes.ok) throw new Error("Save failed");

      // Send a friendly welcome test push so the user sees it immediately on their device
      await fetch("/api/notifications/push", { method: "PUT" }).catch(() => {});

      setFeedback(
        isRtl
          ? "تم التفعيل! ستصلك إشعارات ميزانك الذكية حتى وأنت خارج الموقع."
          : "Enabled! Mizanak will now send smart notifications even when you're outside the site."
      );
      setTimeout(() => setVisible(false), 3200);
    } catch {
      setFeedback(
        isRtl
          ? "تعذر تفعيل إشعارات الجهاز حالياً. يمكنك تفعيلها لاحقاً من الإعدادات."
          : "Could not enable push right now. You can enable it anytime in Profile settings."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mizan-surface-enter relative z-10 mx-4 mt-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-primary-green/25 bg-white/95 px-4 py-2.5 text-xs shadow-xs">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-green/10 text-primary-green">
          <BellRing className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className="font-bold text-dark-green leading-snug">
          {feedback ??
            (isRtl
              ? "هل تسمح لميزانك بإرسال إشعارات ذكية لتذكيرك بوجباتك وأهدافك حتى وأنت خارج الموقع؟"
              : "Allow Mizanak to send smart, gentle reminders for your meals and goals even when you're outside the site?")}
        </p>
      </div>
      {!feedback && (
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={handleAllow}
            className="rounded-xl bg-primary-green px-3.5 py-1.5 text-xs font-bold text-white hover:bg-dark-green transition cursor-pointer disabled:opacity-50"
          >
            {busy
              ? isRtl
                ? "جاري التفعيل..."
                : "Enabling..."
              : isRtl
              ? "نعم، فعّل الإشعارات"
              : "Allow Notifications"}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={isRtl ? "لاحقاً" : "Not now"}
            className="rounded-lg p-1.5 text-dark-green/65 hover:bg-off-white hover:text-dark-green transition cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
