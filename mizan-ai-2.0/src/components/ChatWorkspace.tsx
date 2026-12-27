"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { ChatSidebar, type ConversationItem } from "./ChatSidebar";
import { NutritionPanel, type DashboardData } from "./NutritionPanel";
import { NutritionCard, type StructuredCardData } from "./NutritionCards";
import { MizanLogo } from "./MizanLogo";
import {
  Send,
  PanelLeft,
  PanelRight,
  Copy,
  Check,
  Sparkles,
  Lock,
} from "lucide-react";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  structuredCard?: StructuredCardData | null;
}

const EMPTY_DASHBOARD: DashboardData = {
  authenticated: false,
  targets: { calories: 2000, protein: 130, carbs: 220, fat: 65 },
  consumed: { calories: 0, protein: 0, carbs: 0, fat: 0 },
  meals: [],
};

export function ChatWorkspace() {
  const { locale, isRtl, toggleLocale } = useLocale();
  const [user, setUser] = useState<{ id: string; name: string; email: string; role: string } | null>(null);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData>(EMPTY_DASHBOARD);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [guestRemaining, setGuestRemaining] = useState<number | null>(3);
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileLeft, setMobileLeft] = useState(false);
  const [mobileRight, setMobileRight] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

  async function refreshDashboard() {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await fetch(`/api/dashboard?date=${today}`);
      if (res.ok) setDashboard(await res.json());
    } catch {
      // ignore transient network fetch errors on passive refresh
    }
  }

  async function refreshConversations() {
    try {
      const res = await fetch("/api/conversations");
      if (res.ok) {
        const data = await res.json();
        setConversations(data.conversations || []);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setUser(d?.user ?? null);
        if (d?.user) setGuestRemaining(null);
      })
      .catch(() => {});
    refreshDashboard();
    refreshConversations();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    if (!showAuthGate) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAuthGate(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAuthGate]);

  async function loadConversation(id: string) {
    try {
      const res = await fetch(`/api/conversations/${id}`);
      if (res.ok) {
        const data = await res.json();
        setActiveConvId(id);
        setMessages(data.messages || []);
      }
    } catch {
      setActionError(isRtl ? "تعذر تحميل المحادثة." : "Failed to load conversation.");
    }
  }

  async function deleteConversation(id: string) {
    try {
      const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeConvId === id) {
          setActiveConvId(null);
          setMessages([]);
        }
      }
    } catch {
      setActionError(isRtl ? "تعذر حذف المحادثة." : "Failed to delete conversation.");
    }
  }

  async function handleDeleteMeal(id: string) {
    try {
      const res = await fetch(`/api/meals/${id}`, { method: "DELETE" });
      if (res.ok) refreshDashboard();
    } catch {
      setActionError(isRtl ? "تعذر حذف الوجبة." : "Failed to delete meal.");
    }
  }

  async function handleEditMeal(
    id: string,
    patch: { name?: string; calories?: number; quantityGrams?: number }
  ) {
    try {
      const res = await fetch(`/api/meals/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        await refreshDashboard();
      } else {
        setActionError(isRtl ? "تعذر تعديل الوجبة." : "Failed to update meal.");
      }
    } catch {
      setActionError(isRtl ? "تعذر تعديل الوجبة." : "Failed to update meal.");
    }
  }

  async function handleLogout() {
    setActionError(null);
    try {
      const res = await fetch("/api/auth/sign-out", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(
          data.error ||
            (isRtl ? "تعذر تسجيل الخروج حالياً، يرجى المحاولة مجدداً." : "Sign out failed. Please try again.")
        );
        return;
      }
      window.location.href = "/sign-in";
    } catch {
      setActionError(
        isRtl ? "تعذر الاتصال بالخادم لتسجيل الخروج." : "Network error while signing out. Please retry."
      );
    }
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    const tempId = `temp_${Date.now()}`;
    setInput("");
    setActionError(null);
    setMessages((prev) => [...prev, { id: tempId, role: "user", content: text }]);
    setSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          conversationId: activeConvId,
          locale,
          localDate: new Date().toISOString().slice(0, 10),
        }),
      });

      const data = await res.json();

      if (res.status === 402 || data.requiresAuth) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setGuestRemaining(0);
        setShowAuthGate(true);
        return;
      }

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            role: "assistant",
            content:
              data.error ||
              (isRtl ? "حدث خطأ مؤقت، حاول مجدداً." : "Temporary error, please retry."),
          },
        ]);
        return;
      }

      if (data.conversationId && !activeConvId) {
        setActiveConvId(data.conversationId);
        refreshConversations();
      }
      if (typeof data.guestRemaining === "number") {
        setGuestRemaining(data.guestRemaining);
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        data.userMessage,
        data.assistantMessage,
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: "assistant",
          content: isRtl ? "تعذر الاتصال بالخادم." : "Network connection failed.",
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  const quickPrompts = isRtl
    ? [
        "ساعدني أحدد هدفي الغذائي واحتياجي اليومي خطوة بخطوة",
        "أكلت 200 غرام صدر دجاج مشوي مع سلطة، احسبلي إياها",
        "كم سعرة في منقوشة زعتر؟",
        "كم دقيقة مشي أحتاج لحرق 300 سعرة تقريباً؟",
        "حلّل نظامي الغذائي اليوم وأعطني نصيحة للوجبة الجاية",
      ]
    : [
        "Help me set my nutrition goal and daily calorie target step by step",
        "I ate 200g grilled chicken breast with salad, calculate it",
        "How many calories are in a thyme Manousheh?",
        "How long should I walk to burn approximately 300 calories?",
        "Analyze my daily nutrition today and suggest my next meal",
      ];

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white">
      {/* Desktop Left Sidebar */}
      {leftOpen && (
        <div className="hidden md:block w-64 shrink-0 h-full">
          <ChatSidebar
            isRtl={isRtl}
            toggleLocale={toggleLocale}
            user={user}
            conversations={conversations}
            activeId={activeConvId}
            onNewChat={() => {
              setActiveConvId(null);
              setMessages([]);
            }}
            onSelectConv={loadConversation}
            onDeleteConv={deleteConversation}
            onLogout={handleLogout}
          />
        </div>
      )}

      {/* Mobile Left Drawer */}
      {mobileLeft && (
        <div className="fixed inset-0 z-50 flex md:hidden bg-black/30">
          <div className="w-72 h-full bg-off-white shadow-xl">
            <ChatSidebar
              isRtl={isRtl}
              toggleLocale={toggleLocale}
              user={user}
              conversations={conversations}
              activeId={activeConvId}
              onNewChat={() => {
                setActiveConvId(null);
                setMessages([]);
              }}
              onSelectConv={loadConversation}
              onDeleteConv={deleteConversation}
              onLogout={handleLogout}
              onCloseMobile={() => setMobileLeft(false)}
            />
          </div>
          <div className="flex-1" onClick={() => setMobileLeft(false)} />
        </div>
      )}

      {/* Center Conversation Area */}
      <main className="flex flex-1 flex-col min-w-0 h-full">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-border-warm bg-white px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLeftOpen((v) => !v)}
              className="hidden md:flex rounded-lg p-1.5 text-dark-green/80 hover:bg-off-white cursor-pointer"
              aria-label={isRtl ? "إظهار أو إخفاء القائمة الجانبية" : "Toggle sidebar"}
              title={isRtl ? "القائمة الجانبية" : "Toggle Sidebar"}
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobileLeft(true)}
              aria-label={isRtl ? "فتح القائمة الجانبية" : "Open sidebar"}
              className="md:hidden rounded-lg p-1.5 text-dark-green/80 hover:bg-off-white cursor-pointer"
            >
              <PanelLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-extrabold text-dark-green flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              {isRtl ? "ميزان AI" : "Mizan AI"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {!user && guestRemaining !== null && (
              <button
                type="button"
                onClick={() => setShowAuthGate(true)}
                className="rounded-full border border-accent-orange/30 bg-accent-orange/10 px-3 py-1 text-xs font-bold text-accent-orange-hover cursor-pointer"
              >
                {isRtl
                  ? `تجربة مجانية: متبقي ${guestRemaining} أسئلة`
                  : `Guest mode: ${guestRemaining} left`}
              </button>
            )}
            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              className="hidden lg:flex rounded-lg p-1.5 text-dark-green/80 hover:bg-off-white cursor-pointer"
              aria-label={isRtl ? "إظهار أو إخفاء لوحة التغذية" : "Toggle nutrition panel"}
              title={isRtl ? "لوحة التغذية" : "Toggle Nutrition Panel"}
            >
              <PanelRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobileRight(true)}
              aria-label={isRtl ? "فتح ملخص السعرات اليومي" : "Open daily nutrition summary"}
              className="lg:hidden rounded-lg border border-border-warm bg-off-white px-2.5 py-1 text-xs font-bold text-primary-green cursor-pointer"
            >
              {dashboard.consumed.calories} kcal
            </button>
          </div>
        </header>

        {actionError && (
          <div
            role="alert"
            className="mx-4 mt-2 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="ms-3 underline cursor-pointer"
            >
              {isRtl ? "إغلاق" : "Dismiss"}
            </button>
          </div>
        )}

        {/* Messages / Welcome Area */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto max-w-3xl">
            {messages.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="py-10 text-center space-y-6"
              >
                <div className="mx-auto flex justify-center">
                  <MizanLogo size={54} className="shadow-md rounded-2xl" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-dark-green">
                    {isRtl
                      ? `أهلاً بك في ميزان${user ? ` يا ${user.name}` : ""}!`
                      : `Welcome to Mizan${user ? `, ${user.name}` : ""}!`}
                  </h1>
                  <p className="mx-auto max-w-lg text-sm text-dark-green/80 leading-relaxed">
                    {isRtl
                      ? "أنا مساعدك الغذائي الذكي. اسألني عن أي طعام، سجّل وجباتك بسهولة، أو احسب احتياجك اليومي بدقة."
                      : "I'm your intelligent nutrition coach. Ask about any food, log meals with one click, or build your personalized daily plan."}
                  </p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 text-start pt-2">
                  {quickPrompts.map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => sendMessage(p)}
                      className="rounded-2xl border border-border-warm bg-off-white p-3.5 text-xs font-semibold text-dark-green hover:border-primary-green/50 hover:bg-white transition cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </motion.div>
            ) : (
              <div className="space-y-5" aria-live="polite">
                <AnimatePresence initial={false}>
                  {messages.map((m) => (
                    <motion.div
                      key={m.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                          m.role === "user"
                            ? "bg-dark-green text-white"
                            : "border border-border-warm bg-white text-dark-green shadow-xs"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.content}</p>

                        {m.role === "assistant" && m.structuredCard && (
                          <NutritionCard
                            card={m.structuredCard}
                            messageId={m.id}
                            isRtl={isRtl}
                            isAuthenticated={Boolean(user)}
                            onMealLogged={refreshDashboard}
                            onRequireAuth={() => setShowAuthGate(true)}
                          />
                        )}

                        {m.role === "assistant" && (
                          <div className="mt-2 flex items-center gap-2 pt-1 border-t border-border-warm/60">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(m.content);
                                setCopiedId(m.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="inline-flex items-center gap-1 text-xs text-dark-green/75 hover:text-primary-green cursor-pointer"
                            >
                              {copiedId === m.id ? (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              )}
                              {isRtl ? "نسخ" : "Copy"}
                            </button>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>

                {sending && (
                  <div className="flex justify-start" role="status">
                    <div className="rounded-2xl border border-border-warm bg-off-white px-4 py-3 text-xs font-semibold text-primary-green animate-pulse">
                      {isRtl ? "ميزان يحلّل المعلومات الغذائية..." : "Mizan is analyzing nutrition data..."}
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </div>

        {/* Message Composer */}
        <div className="shrink-0 border-t border-border-warm bg-white p-3 sm:p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-border-warm bg-off-white p-2 focus-within:border-primary-green transition"
          >
            <textarea
              rows={1}
              aria-label={isRtl ? "رسالتك إلى مساعد ميزان" : "Message to Mizan AI"}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={
                isRtl
                  ? "اكتب وجبتك أو سؤالك الغذائي..."
                  : "Ask about a food or log a meal..."
              }
              className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm leading-6 text-dark-green outline-none placeholder:text-dark-green/65"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-orange text-white hover:bg-accent-orange-hover disabled:opacity-45 transition cursor-pointer"
              aria-label={isRtl ? "إرسال الرسالة" : "Send message"}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </main>

      {/* Desktop Right Contextual Panel */}
      {rightOpen && (
        <div className="hidden lg:block w-80 shrink-0 h-full">
          <NutritionPanel
            data={dashboard}
            isRtl={isRtl}
            onDeleteMeal={handleDeleteMeal}
            onEditMeal={handleEditMeal}
          />
        </div>
      )}

      {/* Mobile Right Drawer */}
      {mobileRight && (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden bg-black/30">
          <div className="flex-1" onClick={() => setMobileRight(false)} />
          <div className="w-80 h-full bg-off-white shadow-xl">
            <NutritionPanel
              data={dashboard}
              isRtl={isRtl}
              onDeleteMeal={handleDeleteMeal}
              onEditMeal={handleEditMeal}
              onCloseMobile={() => setMobileRight(false)}
            />
          </div>
        </div>
      )}

      {/* Guest-to-Auth Preservation Modal */}
      {showAuthGate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-gate-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-orange/15 text-accent-orange">
              <Lock className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 id="auth-gate-title" className="text-xl font-extrabold text-dark-green">
              {isRtl ? "أكمل رحلتك واحفظ محادثتك!" : "Save your conversation & continue!"}
            </h2>
            <p className="text-sm text-dark-green/80 leading-relaxed">
              {isRtl
                ? "أنشئ حساباً مجانياً خلال ثوانٍ لنقل محادثتك الحالية معك، تسجيل وجباتك اليومية، وحساب أهدافك بدقة."
                : "Create a free account in seconds. Your current guest conversation will transfer automatically with your account."}
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <Link
                href="/api/auth/google"
                className="w-full rounded-xl bg-dark-green py-3 text-sm font-bold text-white hover:bg-primary-green transition"
              >
                {isRtl ? "المتابعة عبر Google" : "Continue with Google"}
              </Link>
              <Link
                href="/sign-up"
                className="w-full rounded-xl bg-accent-orange py-3 text-sm font-bold text-white hover:bg-accent-orange-hover transition"
              >
                {isRtl ? "إنشاء حساب بالإيميل" : "Create Account with Email"}
              </Link>
              <Link
                href="/sign-in"
                className="text-xs font-bold text-primary-green hover:underline pt-1"
              >
                {isRtl ? "لدي حساب بالفعل — تسجيل الدخول" : "Already have an account? Sign In"}
              </Link>
              <button
                type="button"
                onClick={() => setShowAuthGate(false)}
                className="text-xs font-semibold text-dark-green/75 hover:underline pt-1 cursor-pointer"
              >
                {isRtl ? "إغلاق" : "Dismiss"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
