"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MizanLogo } from "./MizanLogo";
import {
  Plus,
  Check,
  MessageSquare,
  Trash2,
  Database,
  User,
  Flame,
  ShieldCheck,
  Globe,
  LogOut,
  LogIn,
  X,
  Flag,
  MessageSquareHeart,
  Info,
  Settings,
  ChevronUp,
} from "lucide-react";

export interface ConversationItem {
  id: string;
  title: string;
  updatedAt: string;
}

interface Props {
  isRtl: boolean;
  toggleLocale: () => void;
  user: { id: string; name: string; email: string; role: string } | null;
  conversations: ConversationItem[];
  activeId: string | null;
  onNewChat: () => void;
  onSelectConv: (id: string) => void;
  onDeleteConv: (id: string) => void;
  onLogout: () => void;
  onShareFeedback?: () => void;
  onReportIssue?: () => void;
  onCloseMobile?: () => void;
}

export function ChatSidebar({
  isRtl,
  toggleLocale,
  user,
  conversations,
  activeId,
  onNewChat,
  onSelectConv,
  onDeleteConv,
  onLogout,
  onShareFeedback,
  onReportIssue,
  onCloseMobile,
}: Props) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [justResetNewChat, setJustResetNewChat] = useState(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  function handleNewChatClick() {
    onNewChat();
    setJustResetNewChat(true);
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => {
      setJustResetNewChat(false);
    }, 1200);
    onCloseMobile?.();
  }

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [settingsOpen]);

  return (
    <aside
      aria-label={isRtl ? "القائمة الجانبية للمحادثات" : "Conversations navigation"}
      className="flex h-full flex-col bg-off-white border-e border-border-warm p-2 md:p-3"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-0.5 pb-2.5 md:px-1 md:pb-3">
        <Link href="/" className="flex items-center gap-1.5 md:gap-2 min-w-0">
          <MizanLogo size={26} />
          <span className="text-sm md:text-base font-extrabold text-dark-green truncate">
            {isRtl ? "ميزانك" : "Mizanak"}
          </span>
        </Link>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={isRtl ? "إغلاق القائمة" : "Close sidebar"}
            className="md:hidden rounded-lg p-1 text-dark-green/75 hover:bg-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* New Chat Button (100% client-side — zero DB write; safe to click repeatedly) */}
      <button
        type="button"
        onClick={handleNewChatClick}
        className={`mb-2.5 md:mb-3 flex w-full items-center justify-center gap-1 rounded-xl px-2 py-1.5 md:px-3 md:py-2 text-[11px] md:text-xs font-bold text-white active:scale-[0.97] transition-all duration-150 cursor-pointer ${
          justResetNewChat
            ? "bg-primary-green ring-2 ring-primary-green/30"
            : "bg-dark-green hover:bg-primary-green"
        }`}
      >
        {justResetNewChat ? (
          <Check className="h-3.5 w-3.5 md:h-4 md:w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Plus className="h-3.5 w-3.5 md:h-4 md:w-4 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">
          {justResetNewChat
            ? isRtl
              ? "جاهز لمحادثة جديدة"
              : "New Chat Ready"
            : isRtl
            ? "محادثة جديدة"
            : "New Chat"}
        </span>
      </button>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto space-y-1 pe-0.5">
        <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-dark-green/70">
          {isRtl ? "المحادثات السابقة" : "Recent Chats"}
        </p>
        {conversations.length === 0 ? (
          <p className="px-2 py-2 text-xs text-dark-green/70">
            {isRtl ? "لا توجد محادثات محفوظة بعد." : "No saved conversations yet."}
          </p>
        ) : (
          conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-xl px-2 py-1.5 text-xs transition ${
                activeId === c.id
                  ? "bg-white font-bold text-primary-green shadow-xs border border-border-warm"
                  : "text-dark-green/85 hover:bg-white/70"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectConv(c.id);
                  onCloseMobile?.();
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-start cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                <span className="truncate">{c.title}</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteConv(c.id)}
                className="opacity-70 group-hover:opacity-100 focus-visible:opacity-100 p-1 text-dark-green/65 hover:text-red-700 cursor-pointer"
                aria-label={isRtl ? `حذف المحادثة ${c.title}` : `Delete conversation ${c.title}`}
                title={isRtl ? "حذف" : "Delete"}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Unified Collapsible Vertical Settings Navigation */}
      <div ref={menuRef} className="relative mt-3 border-t border-border-warm pt-3">
        {settingsOpen && (
          <nav
            aria-label={isRtl ? "قائمة الإعدادات والتنقل" : "Settings and navigation menu"}
            className="mizan-surface-enter absolute bottom-full inset-x-0 mb-2 z-40 rounded-2xl border border-border-warm bg-white p-1.5 shadow-xl space-y-0.5 text-xs font-semibold"
          >
            <Link
              href="/foods"
              onClick={() => {
                setSettingsOpen(false);
                onCloseMobile?.();
              }}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-dark-green/90 hover:bg-off-white transition"
            >
              <Database className="h-4 w-4 text-primary-green shrink-0" aria-hidden="true" />
              <span>{isRtl ? "مستكشف الأطعمة" : "Food Explorer"}</span>
            </Link>
            <Link
              href="/activity"
              onClick={() => {
                setSettingsOpen(false);
                onCloseMobile?.();
              }}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-dark-green/90 hover:bg-off-white transition"
            >
              <Flame className="h-4 w-4 text-accent-orange shrink-0" aria-hidden="true" />
              <span>{isRtl ? "الإنجازات والشعلة" : "Activity & Achievements"}</span>
            </Link>
            <Link
              href="/profile"
              onClick={() => {
                setSettingsOpen(false);
                onCloseMobile?.();
              }}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-dark-green/90 hover:bg-off-white transition"
            >
              <User className="h-4 w-4 text-primary-green shrink-0" aria-hidden="true" />
              <span>{isRtl ? "ملفي وأهدافي" : "Nutrition Profile"}</span>
            </Link>
            <Link
              href="/about"
              onClick={() => {
                setSettingsOpen(false);
                onCloseMobile?.();
              }}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-dark-green/90 hover:bg-off-white transition"
            >
              <Info className="h-4 w-4 text-primary-green shrink-0" aria-hidden="true" />
              <span>{isRtl ? "عن ميزانك" : "About Mizanak"}</span>
            </Link>
            {(user?.role === "SUPER_ADMIN" || user?.role === "ADMIN") && (
              <Link
                href="/admin"
                onClick={() => {
                  setSettingsOpen(false);
                  onCloseMobile?.();
                }}
                className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-dark-green/90 hover:bg-off-white transition"
              >
                <ShieldCheck className="h-4 w-4 text-dark-green shrink-0" aria-hidden="true" />
                <span>{isRtl ? "لوحة الإدارة" : "Admin Dashboard"}</span>
              </Link>
            )}

            {(onShareFeedback || onReportIssue) && (
              <div className="my-1 border-t border-border-warm/70 pt-1 space-y-0.5">
                {onShareFeedback && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onShareFeedback();
                      onCloseMobile?.();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-dark-green/85 hover:bg-off-white hover:text-primary-green transition cursor-pointer"
                  >
                    <MessageSquareHeart className="h-4 w-4 text-primary-green shrink-0" aria-hidden="true" />
                    <span>{isRtl ? "شاركنا رأيك" : "Share Your Feedback"}</span>
                  </button>
                )}
                {onReportIssue && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onReportIssue();
                      onCloseMobile?.();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-dark-green/85 hover:bg-off-white hover:text-accent-orange-hover transition cursor-pointer"
                  >
                    <Flag className="h-4 w-4 text-accent-orange shrink-0" aria-hidden="true" />
                    <span>{isRtl ? "الإبلاغ عن مشكلة" : "Report a Problem"}</span>
                  </button>
                )}
              </div>
            )}

            <div className="my-1 border-t border-border-warm/70 pt-1 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  toggleLocale();
                  setSettingsOpen(false);
                }}
                aria-label={isRtl ? "Switch language to English" : "التبديل إلى العربية"}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-dark-green/90 hover:bg-off-white transition cursor-pointer"
              >
                <Globe className="h-4 w-4 text-primary-green shrink-0" aria-hidden="true" />
                <span>{isRtl ? "English (EN)" : "العربية (عربي)"}</span>
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-red-700 hover:bg-red-50 transition cursor-pointer"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{isRtl ? "خروج" : "Sign Out"}</span>
                </button>
              ) : (
                <Link
                  href="/sign-in"
                  onClick={() => {
                    setSettingsOpen(false);
                    onCloseMobile?.();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-accent-orange-hover font-bold hover:bg-orange-50 transition"
                >
                  <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{isRtl ? "تسجيل الدخول" : "Sign In"}</span>
                </Link>
              )}
            </div>
          </nav>
        )}

        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          aria-expanded={settingsOpen}
          aria-haspopup="menu"
          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
            settingsOpen
              ? "border-primary-green bg-white text-primary-green shadow-xs"
              : "border-border-warm bg-white text-dark-green hover:border-primary-green/50"
          }`}
        >
          <span className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-primary-green" aria-hidden="true" />
            <span>{isRtl ? "الإعدادات" : "Settings"}</span>
          </span>
          <ChevronUp
            className={`h-3.5 w-3.5 text-dark-green/70 transition-transform duration-200 ${
              settingsOpen ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>
      </div>
    </aside>
  );
}
