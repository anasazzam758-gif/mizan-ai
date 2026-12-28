"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Settings, Sparkles, X } from "lucide-react";

interface NotificationItem {
  id: string;
  category: string;
  priority: string;
  title: string;
  body: string;
  actionUrl: string;
  readAt: string | null;
  createdAt: string;
}

interface Props {
  isRtl: boolean;
  locale: "ar" | "en";
  authenticated: boolean;
}

const CATEGORY_LABELS: Record<string, { ar: string; en: string }> = {
  meal_reminder: { ar: "تذكير وجبة", en: "Meal Reminder" },
  nutrition_progress: { ar: "تقدّم التغذية", en: "Nutrition Progress" },
  protein_goal: { ar: "هدف البروتين", en: "Protein Goal" },
  calorie_goal: { ar: "هدف السعرات", en: "Calorie Goal" },
  exercise_activity: { ar: "النشاط والتمارين", en: "Exercise & Activity" },
  weekly_progress: { ar: "ملخص أسبوعي", en: "Weekly Insight" },
  achievement: { ar: "إنجاز", en: "Achievement" },
  inactivity_reengagement: { ar: "متابعة لطيفة", en: "Check-in" },
  ai_suggestion: { ar: "اقتراح ذكي", en: "AI Suggestion" },
  account_system: { ar: "تنبيه النظام", en: "Account & System" },
};

function formatRelativeTime(iso: string, isRtl: boolean): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return isRtl ? "الآن" : "Just now";
  if (diffMin < 60) return isRtl ? `منذ ${diffMin} د` : `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return isRtl ? `منذ ${diffHrs} س` : `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return isRtl ? `منذ ${diffDays} ي` : `${diffDays}d ago`;
}

export function NotificationBell({ isRtl, locale, authenticated }: Props) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  async function fetchNotifications(evaluate = false) {
    if (!authenticated) return;
    setLoading(true);
    try {
      const url = evaluate
        ? `/api/notifications?evaluate=1&locale=${locale}&limit=25`
        : `/api/notifications?limit=25`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setItems(data.notifications || []);
        setUnreadCount(Number(data.unreadCount || 0));
      }
    } catch {
      // Non-critical background load
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!authenticated) return;
    fetchNotifications(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, locale]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  if (!authenticated) return null;

  async function handleMarkRead(id: string, clicked = false) {
    setItems((prev) =>
      prev.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, clicked }),
    }).catch(() => {});
  }

  async function handleMarkAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })));
    setUnreadCount(0);
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    }).catch(() => {});
  }

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) fetchNotifications(false);
        }}
        aria-label={
          isRtl
            ? `الإشعارات${unreadCount > 0 ? ` (${unreadCount} غير مقروء)` : ""}`
            : `Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative rounded-lg p-1.5 text-dark-green/80 hover:bg-off-white hover:text-dark-green active:scale-95 transition duration-150 cursor-pointer"
        title={isRtl ? "الإشعارات الذكية" : "Smart Notifications"}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-orange px-1 text-[10px] font-extrabold text-white tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={isRtl ? "مركز الإشعارات" : "Notification Center"}
          className="fixed inset-x-3 top-14 z-50 sm:absolute sm:inset-x-auto sm:end-0 sm:top-10 sm:w-96 rounded-2xl border border-border-warm bg-white shadow-xl overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border-warm bg-off-white/70 px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              <h2 className="text-xs font-extrabold text-dark-green">
                {isRtl ? "مركز الإشعارات" : "Notifications"}
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-accent-orange/15 px-2 py-0.5 text-[10px] font-bold text-accent-orange tabular-nums">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-primary-green hover:bg-white transition cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {isRtl ? "قراءة الكل" : "Mark all read"}
                </button>
              )}
              <Link
                href="/profile#notifications"
                onClick={() => setOpen(false)}
                aria-label={isRtl ? "إعدادات الإشعارات" : "Notification settings"}
                className="rounded-lg p-1 text-dark-green/70 hover:bg-white hover:text-dark-green"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isRtl ? "إغلاق الإشعارات" : "Close notifications"}
                className="rounded-lg p-1 text-dark-green/70 hover:bg-white hover:text-dark-green cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Notification list */}
          <div className="max-h-96 overflow-y-auto divide-y divide-border-warm/60">
            {loading && items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-dark-green/65">
                {isRtl ? "جاري تحميل الإشعارات..." : "Loading notifications..."}
              </p>
            ) : items.length === 0 ? (
              <div className="px-5 py-8 text-center space-y-2">
                <Bell className="mx-auto h-6 w-6 text-dark-green/35" aria-hidden="true" />
                <p className="text-xs font-bold text-dark-green">
                  {isRtl ? "لا توجد إشعارات جديدة حالياً" : "You're all caught up!"}
                </p>
                <p className="text-[11px] text-dark-green/65 leading-relaxed">
                  {isRtl
                    ? "ميزانك يرسل إشعارات هادفة فقط في الوقت المناسب حسب وجباتك ونشاطك."
                    : "Mizanak only sends helpful, timely nudges based on your real meals and activity."}
                </p>
              </div>
            ) : (
              items.map((item) => {
                const cat = CATEGORY_LABELS[item.category] ?? {
                  ar: item.category,
                  en: item.category,
                };
                const isUnread = !item.readAt;
                return (
                  <div
                    key={item.id}
                    className={`px-4 py-3 transition ${
                      isUnread ? "bg-emerald-50/40" : "bg-white"
                    } hover:bg-off-white/70`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-primary-green">
                        {isUnread && (
                          <span
                            className="h-2 w-2 rounded-full bg-accent-orange"
                            aria-hidden="true"
                          />
                        )}
                        {isRtl ? cat.ar : cat.en}
                      </span>
                      <span className="text-[10px] text-dark-green/60 shrink-0">
                        {formatRelativeTime(item.createdAt, isRtl)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-extrabold text-dark-green">{item.title}</p>
                    <p className="mt-0.5 text-xs text-dark-green/80 leading-relaxed">{item.body}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <Link
                        href={item.actionUrl.startsWith("/") ? item.actionUrl : "/"}
                        onClick={() => {
                          handleMarkRead(item.id, true);
                          setOpen(false);
                        }}
                        className="text-[11px] font-bold text-accent-orange hover:underline"
                      >
                        {isRtl ? "افتح الآن ←" : "Open →"}
                      </Link>
                      {isUnread && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(item.id, false)}
                          className="text-[11px] font-semibold text-dark-green/65 hover:text-dark-green cursor-pointer"
                        >
                          {isRtl ? "تحديد كمقروء" : "Mark read"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer link to preferences */}
          <div className="border-t border-border-warm bg-off-white/50 px-4 py-2.5 text-center">
            <Link
              href="/profile#notifications"
              onClick={() => setOpen(false)}
              className="text-[11px] font-bold text-primary-green hover:underline"
            >
              {isRtl
                ? "تخصيص أوقات الإشعارات وساعات الهدوء وإشعارات الهاتف"
                : "Customize quiet hours, reminders & mobile push"}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
