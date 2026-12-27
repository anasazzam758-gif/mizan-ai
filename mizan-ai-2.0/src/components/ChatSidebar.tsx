"use client";

import Link from "next/link";
import { MizanLogo } from "./MizanLogo";
import {
  Plus,
  MessageSquare,
  Trash2,
  Database,
  User,
  ShieldCheck,
  Globe,
  LogOut,
  LogIn,
  X,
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
  onCloseMobile,
}: Props) {
  return (
    <aside className="flex h-full flex-col bg-off-white border-e border-border-warm p-3">
      {/* Header */}
      <div className="flex items-center justify-between px-1 pb-3">
        <Link href="/" className="flex items-center gap-2">
          <MizanLogo size={32} />
          <span className="text-lg font-extrabold text-dark-green">
            {isRtl ? "ميزان" : "Mizan"}
          </span>
        </Link>
        {onCloseMobile && (
          <button onClick={onCloseMobile} className="md:hidden p-1 text-dark-green/60">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* New Chat Button */}
      <button
        onClick={() => {
          onNewChat();
          onCloseMobile?.();
        }}
        className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-dark-green px-3 py-2.5 text-xs font-bold text-white hover:bg-primary-green transition cursor-pointer"
      >
        <Plus className="h-4 w-4" />
        {isRtl ? "محادثة جديدة" : "New Conversation"}
      </button>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto space-y-1 pe-0.5">
        <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-dark-green/50">
          {isRtl ? "المحادثات السابقة" : "Recent Chats"}
        </p>
        {conversations.length === 0 ? (
          <p className="px-2 py-2 text-xs text-dark-green/50">
            {isRtl ? "لا توجد محادثات محفوظة بعد." : "No saved conversations yet."}
          </p>
        ) : (
          conversations.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs transition ${
                activeId === c.id
                  ? "bg-white font-bold text-primary-green shadow-xs border border-border-warm"
                  : "text-dark-green/80 hover:bg-white/70"
              }`}
            >
              <button
                onClick={() => {
                  onSelectConv(c.id);
                  onCloseMobile?.();
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-start cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-60" />
                <span className="truncate">{c.title}</span>
              </button>
              <button
                onClick={() => onDeleteConv(c.id)}
                className="opacity-0 group-hover:opacity-100 p-1 text-dark-green/40 hover:text-red-600 cursor-pointer"
                title={isRtl ? "حذف" : "Delete"}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Navigation Links */}
      <div className="mt-3 border-t border-border-warm pt-3 space-y-1 text-xs font-semibold">
        <Link
          href="/foods"
          className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-dark-green/80 hover:bg-white transition"
        >
          <Database className="h-4 w-4 text-primary-green" />
          {isRtl ? "مستكشف الأطعمة" : "Food Explorer"}
        </Link>
        <Link
          href="/profile"
          className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-dark-green/80 hover:bg-white transition"
        >
          <User className="h-4 w-4 text-accent-orange" />
          {isRtl ? "ملفي وأهدافي" : "Nutrition Profile"}
        </Link>
        {(user?.role === "SUPER_ADMIN" || user?.role === "ADMIN") && (
          <Link
            href="/admin"
            className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-dark-green/80 hover:bg-white transition"
          >
            <ShieldCheck className="h-4 w-4 text-dark-green" />
            {isRtl ? "لوحة الإدارة" : "Admin Dashboard"}
          </Link>
        )}
      </div>

      {/* Footer Auth & Language */}
      <div className="mt-3 border-t border-border-warm pt-3 flex items-center justify-between gap-2">
        <button
          onClick={toggleLocale}
          className="flex items-center gap-1 rounded-lg border border-border-warm bg-white px-2.5 py-1.5 text-[11px] font-bold text-dark-green cursor-pointer"
        >
          <Globe className="h-3.5 w-3.5 text-primary-green" />
          {isRtl ? "EN" : "عربي"}
        </button>

        {user ? (
          <button
            onClick={onLogout}
            className="flex items-center gap-1 rounded-lg border border-border-warm bg-white px-2.5 py-1.5 text-[11px] font-bold text-dark-green hover:text-red-600 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            {isRtl ? "خروج" : "Sign Out"}
          </button>
        ) : (
          <Link
            href="/sign-in"
            className="flex items-center gap-1 rounded-lg bg-accent-orange px-3 py-1.5 text-[11px] font-bold text-white hover:bg-accent-orange-hover"
          >
            <LogIn className="h-3.5 w-3.5" />
            {isRtl ? "دخول" : "Sign In"}
          </Link>
        )}
      </div>
    </aside>
  );
}
