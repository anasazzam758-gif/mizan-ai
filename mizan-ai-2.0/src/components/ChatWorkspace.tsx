"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { ChatSidebar, type ConversationItem } from "./ChatSidebar";
import { NutritionPanel, type DashboardData } from "./NutritionPanel";
import { NutritionCard, type StructuredCardData } from "./NutritionCards";
import { ChatMessageRenderer } from "./ChatMessageRenderer";
import { ReportIssueModal } from "./ReportIssueModal";
import { NotificationBell } from "./NotificationBell";
import { PushOptInBanner } from "./PushOptInBanner";
import { MizanLogo } from "./MizanLogo";
import { localizeApiError } from "@/lib/i18n/error-messages";
import { mergeSpeechResults, mergeSpeechText } from "@/lib/voice/speech-merge";
import {
  getProactiveChatCheckIn,
  type ProactiveCheckInState,
} from "@/lib/notifications/notification-engine";
import type { ReportCategory, SubmissionType } from "@/lib/monitoring/user-reports";
import type { ActivityGoalConfig } from "@/lib/nutrition/sports-engine";
import { getFlameMotivation } from "@/lib/activity/activity-engine";
import {
  Send,
  PanelLeft,
  PanelRight,
  Copy,
  Check,
  Sparkles,
  Lock,
  Flag,
  ImagePlus,
  Mic,
  MicOff,
  X,
} from "lucide-react";

interface ChatMessage {
  id: string;
  clientKey?: string;
  role: "user" | "assistant";
  content: string;
  structuredCard?: StructuredCardData | null;
  streamReveal?: boolean;
}

function StreamingMessageText({
  content,
  animate,
}: {
  content: string;
  animate: boolean;
}) {
  const [shown, setShown] = useState(animate ? "" : content);

  useEffect(() => {
    if (!animate) {
      setShown(content);
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || content.length <= 24) {
      setShown(content);
      return;
    }
    let idx = 0;
    let rafId = 0;
    const stepSize = Math.max(4, Math.ceil(content.length / 36));
    const tick = () => {
      idx = Math.min(content.length, idx + stepSize);
      setShown(content.slice(0, idx));
      if (idx < content.length) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [content, animate]);

  return <ChatMessageRenderer content={shown} />;
}

const EMPTY_DASHBOARD: DashboardData = {
  authenticated: false,
  targets: { calories: 2000, protein: 130, carbs: 220, fat: 65 },
  consumed: { calories: 0, protein: 0, carbs: 0, fat: 0 },
  meals: [],
};

export function ChatWorkspace() {
  const { locale, isRtl, toggleLocale } = useLocale();
  const prefersReducedMotion = useReducedMotion();
  const [user, setUser] = useState<{ id: string; name: string; email: string; role: string } | null>(null);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData>(EMPTY_DASHBOARD);
  const [reportModal, setReportModal] = useState<{
    open: boolean;
    mode: SubmissionType;
    category: ReportCategory;
    feature: string;
    contextSnippet: string | null;
  }>({
    open: false,
    mode: "feedback",
    category: "general_feedback",
    feature: "general",
    contextSnippet: null,
  });

  const [input, setInput] = useState("");
  const [attachedImage, setAttachedImage] = useState<{
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    base64Data: string;
    previewUrl: string;
    fileName: string;
  } | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<"ar" | "en">("ar");
  const [interimTranscript, setInterimTranscript] = useState("");
  const recognitionRef = useRef<{ stop: () => void; abort?: () => void } | null>(null);
  const voiceBaseTextRef = useRef("");
  const voiceFinalRef = useRef("");
  const voiceRetryIdxRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sending, setSending] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const convLoadSeqRef = useRef(0);
  const [guestRemaining, setGuestRemaining] = useState<number | null>(3);
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyActivityCategory, setBusyActivityCategory] = useState<string | null>(null);
  const [mountedClientNow, setMountedClientNow] = useState<Date | null>(null);

  useEffect(() => {
    setMountedClientNow(new Date());
  }, []);

  const proactiveCheckIn: ProactiveCheckInState | null = mountedClientNow
    ? getProactiveChatCheckIn({
        userName: user?.name ?? null,
        timezone: dashboard.profileMeta?.timezone ?? "Asia/Beirut",
        now: mountedClientNow,
        todayMealsCount: dashboard.meals.length,
        latestMealCreatedAt: dashboard.meals[0]?.createdAt ?? null,
        remainingCalories:
          dashboard.remaining?.calories ??
          Math.max(0, dashboard.targets.calories - dashboard.consumed.calories),
      })
    : null;

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileLeft, setMobileLeft] = useState(false);
  const [mobileRight, setMobileRight] = useState(false);
  const [welcomeResetKey, setWelcomeResetKey] = useState(0);
  const [newChatNotice, setNewChatNotice] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const newChatNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Synchronous double-click / rapid-click DB locks (prevent duplicate DB queries even within <50ms)
  const sendingRef = useRef(false);
  const activityLockRef = useRef(false);
  const deletingConvIdsRef = useRef<Set<string>>(new Set());
  const deletingMealIdsRef = useRef<Set<string>>(new Set());
  const editingMealIdsRef = useRef<Set<string>>(new Set());
  const loggingOutRef = useRef(false);

  useEffect(() => {
    return () => {
      if (newChatNoticeTimerRef.current) clearTimeout(newChatNoticeTimerRef.current);
    };
  }, []);

  /**
   * 100% client-side reset — NEVER touches the database (safe to click rapidly).
   * Re-animates the welcome canvas, clears drafts/attachments/errors, focuses input,
   * and shows a subtle confirmation pill so the user immediately feels responsive feedback.
   */
  function startNewChat() {
    if (isListening) stopVoiceRecognition();
    convLoadSeqRef.current++;
    setLoadingConv(false);
    setActiveConvId(null);
    setMessages([]);
    setInput("");
    setAttachedImage(null);
    setActionError(null);
    setWelcomeResetKey((k) => k + 1);
    setNewChatNotice(
      isRtl
        ? "جاهز لمحادثة جديدة — اكتب سؤالك أو وجبتك الآن ✨"
        : "Fresh chat ready — type your meal or question ✨"
    );
    if (newChatNoticeTimerRef.current) clearTimeout(newChatNoticeTimerRef.current);
    newChatNoticeTimerRef.current = setTimeout(() => {
      setNewChatNotice(null);
    }, 1800);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }

  async function refreshDashboard() {
    try {
      const res = await fetch("/api/dashboard");
      if (res.ok) setDashboard(await res.json());
    } catch {
      // ignore transient network fetch errors on passive refresh
    }
  }

  async function handleToggleActivity(goal: ActivityGoalConfig, currentlyCompleted: boolean) {
    if (!user || busyActivityCategory || activityLockRef.current) return;
    activityLockRef.current = true;
    setBusyActivityCategory(goal.category);
    setActionError(null);

    // 0ms Instant Optimistic UI update in right panel (works even if dashboard.activity was null!)
    const prevDashboard = dashboard;
    const baseDate = prevDashboard.activity?.date || prevDashboard.date || new Date().toISOString().slice(0, 10);
    const nextWorkouts = new Set(dashboard.activity?.completedWorkoutCategories ?? []);
    if (currentlyCompleted) nextWorkouts.delete(goal.category);
    else nextWorkouts.add(goal.category);
    const workoutsArr = Array.from(nextWorkouts);
    const hasWorkout = workoutsArr.length > 0;
    const totalGoals = 5 as const;
    const otherCats = (dashboard.activity?.completedCategories ?? []).filter((c) => c !== "workout");
    const nextCompletedCats = hasWorkout ? ["workout", ...otherCats] : otherCats;
    const nextCount = Math.min(totalGoals, nextCompletedCats.length);
    const nextPct = Math.round((nextCount / totalGoals) * 100);
    const mot = getFlameMotivation(nextCount, totalGoals);
    setDashboard({
      ...dashboard,
      activity: {
        date: baseDate,
        currentStreak: dashboard.activity?.currentStreak ?? 0,
        longestStreak: dashboard.activity?.longestStreak ?? 0,
        goals: dashboard.activity?.goals ?? [],
        rings: dashboard.activity?.rings ?? [],
        ...(dashboard.activity ?? {}),
        totalGoals,
        completedCount: nextCount,
        completionPct: nextPct,
        allGoalsCompleted: nextCount >= totalGoals,
        completedCategories: nextCompletedCats,
        completedWorkoutCategories: workoutsArr,
        motivationEn: mot.en,
        motivationAr: mot.ar,
      },
    });

    try {
      const date = prevDashboard.activity?.date || prevDashboard.date || new Date().toISOString().slice(0, 10);
      const res = currentlyCompleted
        ? await fetch(
            `/api/activities?date=${encodeURIComponent(date)}&category=${encodeURIComponent(goal.category)}`,
            { method: "DELETE" }
          )
        : await fetch("/api/activities", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              activityDate: date,
              category: goal.category,
              activityType: isRtl ? goal.labelAr : goal.labelEn,
              durationMinutes: goal.targetMinutes,
              intensity: "moderate",
              isRecovery: false,
            }),
          });
      if (res.ok) {
        const actData = await res.json().catch(() => null);
        if (actData?.flame && prevDashboard.activity) {
          setDashboard((cur) =>
            cur.activity
              ? {
                  ...cur,
                  activity: {
                    ...cur.activity,
                    completedCount: actData.flame.completedCount,
                    completionPct: actData.flame.completionPct,
                    allGoalsCompleted: actData.flame.allGoalsCompleted,
                    completedCategories: actData.flame.completedRingIds,
                    completedWorkoutCategories: actData.flame.completedWorkoutCategories,
                    currentStreak: actData.streak?.currentStreak ?? cur.activity.currentStreak,
                    motivationEn: actData.flame.motivationEn,
                    motivationAr: actData.flame.motivationAr,
                  },
                }
              : cur
          );
        } else {
          await refreshDashboard();
        }
      } else {
        setDashboard(prevDashboard);
        setActionError(isRtl ? "تعذر تحديث النشاط اليومي." : "Failed to update daily activity.");
      }
    } catch {
      setDashboard(prevDashboard);
      setActionError(isRtl ? "تعذر الاتصال لتحديث النشاط." : "Network error updating activity.");
    } finally {
      activityLockRef.current = false;
      setBusyActivityCategory(null);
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

  // Parallel initial fetch (eliminates sequential auth -> dashboard waterfall!)
  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/dashboard").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/conversations").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([meData, dashData, convData]) => {
      setUser(meData?.user ?? null);
      if (meData?.user) {
        setGuestRemaining(null);
      }
      if (dashData) {
        setDashboard(dashData);
      }
      if (convData?.conversations) {
        setConversations(convData.conversations);
      }
    });
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "end",
    });
  }, [messages, sending, prefersReducedMotion]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [input]);

  useEffect(() => {
    if (!showAuthGate) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAuthGate(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAuthGate]);

  async function loadConversation(id: string) {
    const seq = ++convLoadSeqRef.current;
    setLoadingConv(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/conversations/${id}`, { cache: "no-store" });
      if (seq !== convLoadSeqRef.current) return;
      if (res.ok) {
        const data = await res.json();
        setActiveConvId(id);
        setMessages(Array.isArray(data.messages) ? data.messages : []);
      } else {
        const errData = await res.json().catch(() => ({}));
        setActionError(
          localizeApiError(
            errData.errorCode,
            errData.error,
            isRtl,
            "تعذر تحميل هذه المحادثة. جرّب مرة أخرى.",
            "Failed to load this conversation. Please try again."
          )
        );
      }
    } catch {
      if (seq !== convLoadSeqRef.current) return;
      setActionError(isRtl ? "تعذر الاتصال لتحميل المحادثة." : "Network error loading conversation.");
    } finally {
      if (seq === convLoadSeqRef.current) {
        setLoadingConv(false);
      }
    }
  }

  async function deleteConversation(id: string) {
    if (deletingConvIdsRef.current.has(id)) return;
    deletingConvIdsRef.current.add(id);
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
    } finally {
      deletingConvIdsRef.current.delete(id);
    }
  }

  async function handleDeleteMeal(id: string) {
    if (deletingMealIdsRef.current.has(id)) return;
    deletingMealIdsRef.current.add(id);
    // 0ms Optimistic UI removal with automatic rollback if server fails
    const prevDashboard = dashboard;
    const removed = dashboard.meals.find((m) => m.id === id);
    if (removed) {
      const nextMeals = dashboard.meals.filter((m) => m.id !== id);
      const nextCal = Math.max(0, Math.round(dashboard.consumed.calories - removed.calories));
      const nextP = Math.max(0, Math.round((dashboard.consumed.protein - removed.protein) * 10) / 10);
      const nextC = Math.max(0, Math.round((dashboard.consumed.carbs - removed.carbs) * 10) / 10);
      const nextF = Math.max(0, Math.round((dashboard.consumed.fat - removed.fat) * 10) / 10);
      setDashboard({
        ...dashboard,
        meals: nextMeals,
        consumed: { calories: nextCal, protein: nextP, carbs: nextC, fat: nextF },
        remaining: {
          calories: Math.max(0, dashboard.targets.calories - nextCal),
          protein: Math.max(0, Math.round((dashboard.targets.protein - nextP) * 10) / 10),
          carbs: Math.max(0, Math.round((dashboard.targets.carbs - nextC) * 10) / 10),
          fat: Math.max(0, Math.round((dashboard.targets.fat - nextF) * 10) / 10),
        },
      });
    }
    try {
      const res = await fetch(`/api/meals/${id}`, { method: "DELETE" });
      if (res.ok) {
        refreshDashboard();
      } else {
        setDashboard(prevDashboard);
        setActionError(isRtl ? "تعذر حذف الوجبة." : "Failed to delete meal.");
      }
    } catch {
      setDashboard(prevDashboard);
      setActionError(isRtl ? "تعذر حذف الوجبة." : "Failed to delete meal.");
    } finally {
      deletingMealIdsRef.current.delete(id);
    }
  }

  async function handleEditMeal(
    id: string,
    patch: { name?: string; calories?: number; quantityGrams?: number }
  ) {
    if (editingMealIdsRef.current.has(id)) return;
    editingMealIdsRef.current.add(id);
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
    } finally {
      editingMealIdsRef.current.delete(id);
    }
  }

  async function handleLogout() {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setActionError(null);
    try {
      const res = await fetch("/api/auth/sign-out", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(
          data.error ||
            (isRtl ? "تعذر تسجيل الخروج حالياً، يرجى المحاولة مجدداً." : "Sign out failed. Please try again.")
        );
        loggingOutRef.current = false;
        return;
      }
      window.location.href = "/sign-in";
    } catch {
      loggingOutRef.current = false;
      setActionError(
        isRtl ? "تعذر الاتصال بالخادم لتسجيل الخروج." : "Network error while signing out. Please retry."
      );
    }
  }

  useEffect(() => {
    try {
      const savedVoice = localStorage.getItem("mizan_voice_lang");
      if (savedVoice === "ar" || savedVoice === "en") {
        setVoiceLang(savedVoice);
      }
    } catch {
      // ignore storage errors
    }
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  function stopVoiceRecognition() {
    const active = recognitionRef.current;
    recognitionRef.current = null;
    if (active) {
      try {
        active.stop();
      } catch {
        // ignore stop race
      }
    }
    setIsListening(false);
    setInterimTranscript("");
  }

  function startVoiceRecognition(targetLang: "ar" | "en", retryIdx = 0) {
    if (typeof window === "undefined") return;
    type SpeechRecEvent = {
      resultIndex?: number;
      results: ArrayLike<{ 0?: { transcript?: string }; isFinal?: boolean }>;
    };
    type SpeechRecInstance = {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      maxAlternatives?: number;
      onresult: ((ev: SpeechRecEvent) => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort?: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };

    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setActionError(
        isRtl
          ? "التسجيل الصوتي غير مدعوم في هذا المتصفح. جرّب Chrome أو Edge أو Safari."
          : "Voice input is not supported in this browser. Try Chrome, Edge, or Safari."
      );
      return;
    }

    const arabicFallbacks = ["ar-SA", "ar-EG", "ar-LB", "ar"];
    const langCode =
      targetLang === "ar"
        ? arabicFallbacks[Math.min(retryIdx, arabicFallbacks.length - 1)]
        : "en-US";

    setActionError(null);
    voiceRetryIdxRef.current = retryIdx;
    if (retryIdx === 0) {
      voiceBaseTextRef.current = input.trim();
      voiceFinalRef.current = "";
    }

    const isAndroid =
      typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || "");

    const rec = new SpeechRec();
    rec.lang = langCode;
    rec.interimResults = true;
    // Android Chrome & Samsung Internet emit duplicate cumulative `isFinal` prefixes when
    // `continuous = true`; single-utterance mode + overlap deduplication eliminates repetition.
    rec.continuous = !isAndroid;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const merged = mergeSpeechResults(event.results);
      voiceFinalRef.current = merged.finals;
      setInterimTranscript(merged.interim);

      const combined = mergeSpeechText(voiceBaseTextRef.current, merged.combined).slice(0, 2000);
      if (combined) {
        setInput(combined);
      }
    };

    rec.onerror = (event) => {
      const code = event.error || "";
      if (
        code === "language-not-supported" &&
        targetLang === "ar" &&
        voiceRetryIdxRef.current < arabicFallbacks.length - 1
      ) {
        recognitionRef.current = null;
        startVoiceRecognition("ar", voiceRetryIdxRef.current + 1);
        return;
      }

      if (code === "aborted") {
        setIsListening(false);
        setInterimTranscript("");
        return;
      }

      setIsListening(false);
      setInterimTranscript("");
      recognitionRef.current = null;

      if (code === "not-allowed" || code === "service-not-allowed") {
        setActionError(
          isRtl
            ? "لم يتم منح إذن الميكروفون. اسمح بالوصول للميكروفون من إعدادات المتصفح."
            : "Microphone permission was denied. Allow microphone access in your browser settings."
        );
      } else if (code === "audio-capture") {
        setActionError(
          isRtl
            ? "لم يتم العثور على ميكروفون متصل بجهازك."
            : "No microphone was detected on your device."
        );
      } else if (code === "network") {
        setActionError(
          isRtl
            ? "تعرّف الصوت يحتاج اتصال إنترنت نشط. تأكد من الاتصال وحاول مجدداً."
            : "Voice recognition requires an active internet connection. Please retry."
        );
      } else if (code === "no-speech") {
        setActionError(
          isRtl
            ? "لم نسمع صوتاً واضحاً — اضغط على الميكروفون وتحدث بصوت واضح."
            : "No speech detected — tap the microphone and speak clearly."
        );
      }
    };

    rec.onend = () => {
      // Only clear if this instance is still the active one
      if (recognitionRef.current === rec) {
        recognitionRef.current = null;
        setIsListening(false);
        setInterimTranscript("");
      }
    };

    try {
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
    }
  }

  function handleToggleVoice() {
    if (isListening) {
      stopVoiceRecognition();
      return;
    }
    startVoiceRecognition(voiceLang, 0);
  }

  function handleSwitchVoiceLang(nextLang: "ar" | "en") {
    setVoiceLang(nextLang);
    try {
      localStorage.setItem("mizan_voice_lang", nextLang);
    } catch {
      // ignore
    }
    if (isListening) {
      const active = recognitionRef.current;
      recognitionRef.current = null;
      try {
        active?.abort?.();
        active?.stop();
      } catch {
        // ignore
      }
      setTimeout(() => startVoiceRecognition(nextLang, 0), 120);
    }
  }

  function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      setActionError(
        isRtl
          ? "يرجى اختيار صورة بصيغة JPEG أو PNG أو WebP فقط."
          : "Please select a JPEG, PNG, or WebP meal photo."
      );
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setActionError(
        isRtl
          ? "حجم الصورة كبير جداً (الحد الأقصى 4 ميغابايت)."
          : "Image is too large (maximum size is 4MB)."
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = dataUrl.indexOf(",");
      if (commaIdx === -1) return;
      setActionError(null);
      setAttachedImage({
        mimeType: file.type as "image/jpeg" | "image/png" | "image/webp",
        base64Data: dataUrl.slice(commaIdx + 1),
        previewUrl: dataUrl,
        fileName: file.name,
      });
    };
    reader.readAsDataURL(file);
  }

  async function sendMessage(textOverride?: string) {
    if (isListening) stopVoiceRecognition();
    const text = (textOverride ?? input).trim();
    const pendingImg = textOverride ? null : attachedImage;
    if ((!text && !pendingImg) || sending || sendingRef.current) return;

    sendingRef.current = true;
    const displayUserText =
      text ||
      (isRtl
        ? "📷 صورة وجبة للتحليل الغذائي"
        : "📷 Meal photo for nutrition analysis");
    const tempId = `temp_${Date.now()}`;
    setInput("");
    if (pendingImg) setAttachedImage(null);
    setActionError(null);
    setNewChatNotice(null);
    setMessages((prev) => [
      ...prev,
      { id: tempId, clientKey: tempId, role: "user", content: displayUserText },
    ]);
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
          ...(pendingImg
            ? {
                image: {
                  mimeType: pendingImg.mimeType,
                  base64Data: pendingImg.base64Data,
                },
              }
            : {}),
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
            content: localizeApiError(
              data.errorCode,
              data.error,
              isRtl,
              "حدث خطأ مؤقت أثناء معالجة الرسالة، يرجى المحاولة مجدداً.",
              "Temporary error while processing your message, please retry."
            ),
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
        { ...data.userMessage, clientKey: tempId },
        { ...data.assistantMessage, streamReveal: true },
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
      sendingRef.current = false;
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
        "شو أفضل وجبة بعد تمرين كرة القدم لتعويض البروتين والطاقة؟",
      ]
    : [
        "Help me set my nutrition goal and daily calorie target step by step",
        "I ate 200g grilled chicken breast with salad, calculate it",
        "How many calories are in a thyme Manousheh?",
        "How long should I walk to burn approximately 300 calories?",
        "Analyze my daily nutrition today and suggest my next meal",
        "What is the best post-workout meal after football training?",
      ];

  const cloudRowOne = quickPrompts.slice(0, 3);
  const cloudRowTwo = quickPrompts.slice(3, 6);

  return (
    <div className="flex h-screen supports-[height:100dvh]:h-[100dvh] w-full overflow-hidden bg-white">
      {/* Desktop Left Sidebar */}
      {leftOpen && (
        <div className="hidden md:block w-[212px] shrink-0 h-full mizan-surface-enter">
          <ChatSidebar
            isRtl={isRtl}
            toggleLocale={toggleLocale}
            user={user}
            conversations={conversations}
            activeId={activeConvId}
            onNewChat={startNewChat}
            onSelectConv={loadConversation}
            onDeleteConv={deleteConversation}
            onLogout={handleLogout}
            onShareFeedback={() =>
              setReportModal({
                open: true,
                mode: "feedback",
                category: "general_feedback",
                feature: "sidebar",
                contextSnippet: null,
              })
            }
            onReportIssue={() =>
              setReportModal({
                open: true,
                mode: "error_report",
                category: "application_error",
                feature: "sidebar",
                contextSnippet: null,
              })
            }
          />
        </div>
      )}

      {/* Mobile Left Drawer (< 50% screen width on phones) */}
      {mobileLeft && (
        <div className="fixed inset-0 z-50 flex md:hidden bg-black/30 transition-opacity duration-200">
          <div className="w-[46vw] min-w-[168px] max-w-[200px] h-full bg-off-white shadow-xl mizan-surface-enter">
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
              onShareFeedback={() =>
                setReportModal({
                  open: true,
                  mode: "feedback",
                  category: "general_feedback",
                  feature: "sidebar_mobile",
                  contextSnippet: null,
                })
              }
              onReportIssue={() =>
                setReportModal({
                  open: true,
                  mode: "error_report",
                  category: "application_error",
                  feature: "sidebar_mobile",
                  contextSnippet: null,
                })
              }
              onCloseMobile={() => setMobileLeft(false)}
            />
          </div>
          <div className="flex-1" onClick={() => setMobileLeft(false)} />
        </div>
      )}

      {/* Center Conversation Area */}
      <main className="mizan-chat-atmosphere flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        {/* Subtle Ambient Gradient Layers (decorative only, GPU-accelerated) */}
        <div aria-hidden="true" className="mizan-ambient-orb-primary" />
        <div aria-hidden="true" className="mizan-ambient-orb-warm" />
        <div aria-hidden="true" className="mizan-ambient-orb-accent" />

        {/* Top Bar */}
        <header className="relative z-30 flex h-14 shrink-0 items-center justify-between border-b border-border-warm/80 bg-white/85 backdrop-blur-[6px] px-4 transition-colors duration-200">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLeftOpen((v) => !v)}
              className="hidden md:flex rounded-lg p-1.5 text-dark-green/80 hover:bg-off-white hover:text-dark-green active:scale-95 transition duration-150 cursor-pointer"
              aria-label={isRtl ? "إظهار أو إخفاء القائمة الجانبية" : "Toggle sidebar"}
              title={isRtl ? "القائمة الجانبية" : "Toggle Sidebar"}
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobileLeft(true)}
              aria-label={isRtl ? "فتح القائمة الجانبية" : "Open sidebar"}
              className="md:hidden rounded-lg p-1.5 text-dark-green/80 hover:bg-off-white active:scale-95 transition duration-150 cursor-pointer"
            >
              <PanelLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-extrabold text-dark-green flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-accent-orange" aria-hidden="true" />
              {isRtl ? "ميزانك AI" : "Mizanak AI"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {!user && guestRemaining !== null && (
              <button
                type="button"
                onClick={() => setShowAuthGate(true)}
                className="rounded-full border border-accent-orange/30 bg-accent-orange/10 px-3 py-1 text-xs font-bold text-accent-orange-hover hover:bg-accent-orange/15 active:scale-[0.98] transition duration-150 cursor-pointer"
              >
                {isRtl
                  ? `تجربة مجانية: متبقي ${guestRemaining} أسئلة`
                  : `Guest mode: ${guestRemaining} left`}
              </button>
            )}
            <NotificationBell isRtl={isRtl} locale={locale} authenticated={Boolean(user)} />
            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              className="hidden lg:flex rounded-lg p-1.5 text-dark-green/80 hover:bg-off-white hover:text-dark-green active:scale-95 transition duration-150 cursor-pointer"
              aria-label={isRtl ? "إظهار أو إخفاء لوحة التغذية" : "Toggle nutrition panel"}
              title={isRtl ? "لوحة التغذية" : "Toggle Nutrition Panel"}
            >
              <PanelRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobileRight(true)}
              aria-label={isRtl ? "فتح ملخص السعرات اليومي" : "Open daily nutrition summary"}
              className="lg:hidden rounded-lg border border-border-warm bg-off-white px-2.5 py-1 text-xs font-bold text-primary-green hover:bg-white active:scale-95 transition duration-150 cursor-pointer"
            >
              {dashboard.consumed.calories} kcal
            </button>
          </div>
        </header>

        {newChatNotice && (
          <div
            role="status"
            aria-live="polite"
            className="mizan-surface-enter pointer-events-none relative z-10 mx-auto mt-2 w-fit rounded-full border border-primary-green/30 bg-emerald-50/95 px-3.5 py-1 text-[11.5px] font-bold text-primary-green shadow-xs"
          >
            {newChatNotice}
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="mizan-surface-enter relative z-10 mx-4 mt-2 flex items-center justify-between rounded-xl border border-red-200 bg-red-50/95 px-3.5 py-2 text-xs font-semibold text-red-800 shadow-xs"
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

        {/* Gentle one-time Web Push opt-in prompt for signed-in users (shows only when VAPID configured & permission not yet asked) */}
        <PushOptInBanner isRtl={isRtl} authenticated={Boolean(user)} />

        {/* Onboarding prompt banner for signed-in users who haven't completed their profile yet */}
        {user && dashboard.authenticated && dashboard.profileMeta && !dashboard.profileMeta.onboardingCompleted && (
          <div className="mizan-surface-enter relative z-10 mx-4 mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent-orange/35 bg-white/95 px-4 py-2.5 text-xs shadow-xs">
            <p className="font-bold text-dark-green">
              {isRtl
                ? "أكمل بياناتك ورياضتك أولاً ليحسب لك ميزانك السعرات والبروتين والكارب والدهون بدقة!"
                : "Complete your body metrics & sport first so Mizanak calculates your exact daily calories & macros!"}
            </p>
            <Link
              href="/profile"
              className="shrink-0 rounded-xl bg-accent-orange px-3.5 py-1.5 text-xs font-bold text-white hover:bg-accent-orange-hover transition"
            >
              {isRtl ? "إكمال بياناتي الآن" : "Complete My Profile"}
            </Link>
          </div>
        )}

        {/* Messages / Welcome Area */}
        <div className="relative z-10 flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto max-w-3xl">
            {loadingConv ? (
              <div role="status" className="py-16 text-center space-y-2">
                <div className="inline-flex items-center gap-1.5" aria-hidden="true">
                  <span className="mizan-thinking-dot" />
                  <span className="mizan-thinking-dot" />
                  <span className="mizan-thinking-dot" />
                </div>
                <p className="text-xs font-bold text-primary-green">
                  {isRtl ? "جاري تحميل المحادثة..." : "Loading conversation..."}
                </p>
              </div>
            ) : messages.length === 0 ? (
              <motion.div
                key={`welcome-${welcomeResetKey}`}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="py-6 sm:py-10 text-center space-y-4 sm:space-y-6"
              >
                <div className="mx-auto flex justify-center">
                  <MizanLogo
                    size={62}
                    className="drop-shadow-sm transition-transform duration-300 hover:scale-[1.04]"
                  />
                </div>
                <div className="space-y-2">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-dark-green tracking-tight">
                    {proactiveCheckIn
                      ? isRtl
                        ? proactiveCheckIn.headlineAr
                        : proactiveCheckIn.headlineEn
                      : isRtl
                      ? `أهلاً بك في ميزانك${user ? ` يا ${user.name}` : ""}!`
                      : `Welcome to Mizanak${user ? `, ${user.name}` : ""}!`}
                  </h1>
                  <p className="mx-auto max-w-lg text-sm text-dark-green/80 leading-relaxed">
                    {proactiveCheckIn
                      ? isRtl
                        ? proactiveCheckIn.subtitleAr
                        : proactiveCheckIn.subtitleEn
                      : isRtl
                      ? "أنا مساعدك الغذائي الذكي. اسألني عن أي طعام، سجّل وجباتك بسهولة، أو احسب احتياجك اليومي بدقة."
                      : "I'm your intelligent nutrition coach. Ask about any food, log meals with one click, or build your personalized daily plan."}
                  </p>
                  {proactiveCheckIn && proactiveCheckIn.mode !== "daytime_default" && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          sendMessage(
                            isRtl
                              ? proactiveCheckIn.primaryAction.promptAr
                              : proactiveCheckIn.primaryAction.promptEn
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-primary-green px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-dark-green transition cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {isRtl
                          ? proactiveCheckIn.primaryAction.labelAr
                          : proactiveCheckIn.primaryAction.labelEn}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          sendMessage(
                            isRtl
                              ? proactiveCheckIn.secondaryAction.promptAr
                              : proactiveCheckIn.secondaryAction.promptEn
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-border-warm bg-white/95 px-3.5 py-1.5 text-xs font-bold text-dark-green hover:border-primary-green/50 transition cursor-pointer"
                      >
                        {isRtl
                          ? proactiveCheckIn.secondaryAction.labelAr
                          : proactiveCheckIn.secondaryAction.labelEn}
                      </button>
                    </div>
                  )}
                </div>

                {/* Floating Cloud Prompt Streams (Desktop: 2 horizontal opposite tracks; Mobile: vertical drift) */}
                <div className="pt-3 space-y-3">
                  {/* Desktop & Tablet Horizontal Cloud Tracks */}
                  <div className="hidden sm:block space-y-3">
                    <div
                      dir="ltr"
                      className="mizan-cloud-mask-x mizan-cloud-pause overflow-hidden py-1"
                    >
                      <div className="mizan-cloud-track-left gap-3">
                        {[0, 1].map((dup) => (
                          <div
                            key={dup}
                            aria-hidden={dup === 1 ? "true" : undefined}
                            className="flex shrink-0 items-center gap-3 pe-3"
                          >
                            {cloudRowOne.map((p, idx) => (
                              <button
                                key={`${dup}-r1-${idx}`}
                                type="button"
                                tabIndex={dup === 1 ? -1 : 0}
                                dir={isRtl ? "rtl" : "ltr"}
                                onClick={() => sendMessage(p)}
                                className="mizan-cloud-pill whitespace-nowrap rounded-full border border-border-warm/90 bg-white/92 backdrop-blur-[4px] px-4 py-2.5 text-xs font-semibold text-dark-green shadow-[0_4px_14px_-6px_rgba(15,61,38,0.14)] hover:border-accent-orange/50 hover:bg-white hover:shadow-[0_8px_20px_-6px_rgba(194,65,12,0.2)] transition-all duration-200 cursor-pointer"
                              >
                                <Sparkles className="inline-block me-1.5 h-3.5 w-3.5 text-accent-orange" aria-hidden="true" />
                                {p}
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div
                      dir="ltr"
                      className="mizan-cloud-mask-x mizan-cloud-pause overflow-hidden py-1"
                    >
                      <div className="mizan-cloud-track-right gap-3">
                        {[0, 1].map((dup) => (
                          <div
                            key={dup}
                            aria-hidden={dup === 1 ? "true" : undefined}
                            className="flex shrink-0 items-center gap-3 pe-3"
                          >
                            {cloudRowTwo.map((p, idx) => (
                              <button
                                key={`${dup}-r2-${idx}`}
                                type="button"
                                tabIndex={dup === 1 ? -1 : 0}
                                dir={isRtl ? "rtl" : "ltr"}
                                onClick={() => sendMessage(p)}
                                className="mizan-cloud-pill whitespace-nowrap rounded-full border border-border-warm/90 bg-white/92 backdrop-blur-[4px] px-4 py-2.5 text-xs font-semibold text-dark-green shadow-[0_4px_14px_-6px_rgba(15,61,38,0.14)] hover:border-primary-green/55 hover:bg-white hover:shadow-[0_8px_20px_-6px_rgba(30,122,76,0.2)] transition-all duration-200 cursor-pointer"
                              >
                                <Sparkles className="inline-block me-1.5 h-3.5 w-3.5 text-primary-green" aria-hidden="true" />
                                {p}
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Mobile Compact Quick-Prompt Chips (3 sleek compact pills) */}
                  <div className="sm:hidden mx-auto max-w-xs flex flex-col items-center gap-1.5 pt-1">
                    {quickPrompts.slice(0, 3).map((p, idx) => (
                      <button
                        key={`m-chip-${idx}`}
                        type="button"
                        onClick={() => sendMessage(p)}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border-warm/90 bg-white/95 px-3 py-1.5 text-start text-[11px] font-semibold text-dark-green shadow-[0_2px_10px_-4px_rgba(15,61,38,0.12)] active:scale-[0.98] transition cursor-pointer"
                      >
                        <Sparkles
                          className={`h-3 w-3 shrink-0 ${
                            idx % 2 === 0 ? "text-accent-orange" : "text-primary-green"
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{p}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            ) : (
              <div className="space-y-5" aria-live="polite">
                {messages.map((m) => (
                  <div
                    key={m.clientKey || m.id}
                    className={`flex ${
                      m.role === "user"
                        ? "justify-end mizan-msg-user"
                        : "justify-start mizan-msg-assistant"
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed transition-shadow duration-200 ${
                        m.role === "user"
                          ? "bg-dark-green text-white shadow-[0_4px_14px_-4px_rgba(15,61,38,0.28)]"
                          : "border border-border-warm/90 bg-white/95 text-dark-green shadow-[0_2px_10px_-4px_rgba(15,61,38,0.08)]"
                      }`}
                    >
                      {m.role === "user" ? (
                        <ChatMessageRenderer content={m.content} isUser />
                      ) : (
                        <StreamingMessageText
                          content={m.content}
                          animate={Boolean(m.streamReveal)}
                        />
                      )}

                      {m.role === "assistant" && m.structuredCard && (
                        <NutritionCard
                          card={m.structuredCard}
                          messageId={m.id}
                          isRtl={isRtl}
                          isAuthenticated={Boolean(user)}
                          onMealLogged={refreshDashboard}
                          onRequireAuth={() => setShowAuthGate(true)}
                          onQuickReply={
                            m.id === messages[messages.length - 1]?.id && !sending
                              ? (replyText) => sendMessage(replyText)
                              : undefined
                          }
                        />
                      )}

                      {m.role === "assistant" && (
                        <div className="mt-2 flex items-center gap-2 pt-1.5 border-t border-border-warm/60">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(m.content);
                              setCopiedId(m.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-dark-green/75 hover:bg-off-white hover:text-primary-green active:scale-95 transition duration-150 cursor-pointer"
                          >
                            {copiedId === m.id ? (
                              <Check className="h-3 w-3 text-primary-green" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                            {copiedId === m.id
                              ? isRtl
                                ? "تم النسخ"
                                : "Copied"
                              : isRtl
                                ? "نسخ"
                                : "Copy"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReportModal({
                                open: true,
                                mode: "error_report",
                                category: "ai_assistant_error",
                                feature: "ai_chat_message",
                                contextSnippet: m.content.slice(0, 400),
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-dark-green/70 hover:bg-off-white hover:text-accent-orange-hover active:scale-95 transition duration-150 cursor-pointer"
                          >
                            <Flag className="h-3 w-3" aria-hidden="true" />
                            {isRtl ? "إبلاغ" : "Report"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                <AnimatePresence>
                  {!sending &&
                    messages.length > 0 &&
                    messages[messages.length - 1].role === "user" && (
                      <div
                        key="unanswered-recovery"
                        className="flex justify-start"
                      >
                        <div className="max-w-[85%] rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-dark-green space-y-2 shadow-xs">
                          <p className="font-semibold leading-relaxed">
                            {isRtl
                              ? "لم يكتمل رد المساعد لهذه الرسالة بسبب انقطاع مؤقت سابق."
                              : "The assistant reply did not complete for this message due to an earlier interruption."}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const lastMsg = messages[messages.length - 1];
                              if (!lastMsg?.content) return;
                              setMessages((prev) => prev.slice(0, -1));
                              sendMessage(lastMsg.content);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-primary-green px-3.5 py-1.5 text-xs font-bold text-white hover:bg-dark-green transition cursor-pointer"
                          >
                            {isRtl ? "إعادة المحاولة الآن" : "Retry for AI Reply"}
                          </button>
                        </div>
                      </div>
                    )}
                  {sending && (
                    <motion.div
                      key="mizan-thinking-indicator"
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="flex justify-start"
                      role="status"
                    >
                      <div className="inline-flex items-center gap-2.5 rounded-2xl border border-border-warm/90 bg-white/95 px-4 py-3 text-xs font-semibold text-dark-green shadow-[0_2px_10px_-4px_rgba(15,61,38,0.08)]">
                        <span className="inline-flex items-center gap-1" aria-hidden="true">
                          <span className="mizan-thinking-dot" />
                          <span className="mizan-thinking-dot" />
                          <span className="mizan-thinking-dot" />
                        </span>
                        <span className="text-primary-green">
                          {isRtl
                            ? "ميزانك يحلّل المعلومات الغذائية..."
                            : "Mizanak is analyzing nutrition data..."}
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </div>

        {/* Message Composer */}
        <div className="relative z-10 shrink-0 border-t border-border-warm/60 bg-white/90 backdrop-blur-[6px] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 sm:pt-3.5 sm:pb-5">
          {isListening && (
            <div
              role="status"
              aria-live="polite"
              className="mizan-surface-enter mx-auto mb-2 flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50/95 px-3.5 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse shrink-0" aria-hidden="true" />
                <span className="font-bold text-red-900">
                  {voiceLang === "ar"
                    ? isRtl
                      ? "جارٍ الاستماع بالعربية... تحدث الآن"
                      : "Listening in Arabic... speak now"
                    : isRtl
                    ? "جارٍ الاستماع بالإنجليزية... تحدث الآن"
                    : "Listening in English... speak now"}
                </span>
                {interimTranscript && (
                  <span className="hidden sm:inline truncate max-w-[220px] text-[11px] text-red-800/80">
                    «{interimTranscript}»
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex rounded-xl border border-red-200 bg-white p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => handleSwitchVoiceLang("ar")}
                    className={`rounded-lg px-2 py-0.5 transition cursor-pointer ${
                      voiceLang === "ar"
                        ? "bg-primary-green text-white"
                        : "text-dark-green/80 hover:bg-off-white"
                    }`}
                  >
                    عربي
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchVoiceLang("en")}
                    className={`rounded-lg px-2 py-0.5 transition cursor-pointer ${
                      voiceLang === "en"
                        ? "bg-primary-green text-white"
                        : "text-dark-green/80 hover:bg-off-white"
                    }`}
                  >
                    EN
                  </button>
                </div>
                <button
                  type="button"
                  onClick={stopVoiceRecognition}
                  className="rounded-xl bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700 transition cursor-pointer"
                >
                  {isRtl ? "إيقاف" : "Stop"}
                </button>
              </div>
            </div>
          )}
          {attachedImage && (
            <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between gap-2 rounded-2xl border border-primary-green/25 bg-off-white px-3 py-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={attachedImage.previewUrl}
                  alt={isRtl ? "معاينة صورة الوجبة" : "Meal photo preview"}
                  className="h-10 w-10 rounded-xl object-cover border border-border-warm shrink-0"
                />
                <span className="truncate font-semibold text-dark-green">
                  {attachedImage.fileName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                aria-label={isRtl ? "إزالة الصورة" : "Remove photo"}
                className="rounded-lg p-1 text-dark-green/70 hover:bg-white hover:text-red-700 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-border-warm bg-off-white/95 p-2 shadow-[0_2px_10px_-4px_rgba(15,61,38,0.08)] focus-within:border-primary-green/75 focus-within:bg-white focus-within:ring-2 focus-within:ring-primary-green/15 focus-within:shadow-[0_8px_24px_-10px_rgba(15,61,38,0.16)] transition-all duration-200 ease-out"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageSelect}
              className="hidden"
              aria-hidden="true"
              tabIndex={-1}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending}
              aria-label={isRtl ? "إرفاق صورة وجبة" : "Attach meal photo"}
              title={isRtl ? "صورة وجبة (JPEG/PNG/WebP)" : "Attach meal photo"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-warm bg-white text-dark-green/80 hover:border-primary-green/50 hover:text-primary-green transition cursor-pointer disabled:opacity-45"
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleToggleVoice}
              disabled={sending}
              aria-pressed={isListening}
              aria-label={
                isListening
                  ? isRtl ? "إيقاف التسجيل الصوتي" : "Stop voice input"
                  : isRtl ? "التحدث بالصوت" : "Voice input"
              }
              title={
                isListening
                  ? isRtl ? "جارٍ الاستماع... اضغط للإيقاف" : "Listening... click to stop"
                  : isRtl ? "سجّل وجبتك بصوتك" : "Speak your meal"
              }
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition cursor-pointer disabled:opacity-45 ${
                isListening
                  ? "border-red-500 bg-red-600 text-white animate-pulse"
                  : "border-border-warm bg-white text-dark-green/80 hover:border-primary-green/50 hover:text-primary-green"
              }`}
            >
              {isListening ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <textarea
              ref={textareaRef}
              rows={1}
              aria-label={isRtl ? "رسالتك إلى مساعد ميزانك" : "Message to Mizan AI"}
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
              disabled={sending || (!input.trim() && !attachedImage)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-orange text-white shadow-xs hover:bg-accent-orange-hover hover:scale-[1.03] active:scale-[0.95] disabled:scale-100 disabled:shadow-none disabled:opacity-45 transition-all duration-150 cursor-pointer"
              aria-label={isRtl ? "إرسال الرسالة" : "Send message"}
            >
              <Send className={`h-4 w-4 ${isRtl ? "-scale-x-100" : ""}`} aria-hidden="true" />
            </button>
          </form>
          <p className="mx-auto mt-2.5 max-w-3xl text-center text-[11px] font-medium text-dark-green/80">
            {isRtl
              ? "ميزانك — رفيقك الذكي لتغذية متوازنة وأداء رياضي أدق كل يوم · التقديرات إرشادية ولا تغني عن استشارة الطبيب"
              : "Mizanak — Your intelligent companion for balanced nutrition & athletic performance · Guidance only, not medical advice"}
          </p>
        </div>
      </main>

      {/* Desktop Right Contextual Panel */}
      {rightOpen && (
        <div className="hidden lg:block w-[272px] shrink-0 h-full mizan-surface-enter">
          <NutritionPanel
            data={dashboard}
            isRtl={isRtl}
            isAuthenticated={Boolean(user)}
            onDeleteMeal={handleDeleteMeal}
            onEditMeal={handleEditMeal}
            onToggleActivity={handleToggleActivity}
            onRequireAuth={() => setShowAuthGate(true)}
            busyActivityCategory={busyActivityCategory}
          />
        </div>
      )}

      {/* Mobile Right Drawer (< 50% screen width on phones) */}
      {mobileRight && (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden bg-black/30 transition-opacity duration-200">
          <div className="flex-1" onClick={() => setMobileRight(false)} />
          <div className="w-[47vw] min-w-[172px] max-w-[206px] h-full bg-off-white shadow-xl mizan-surface-enter">
            <NutritionPanel
              data={dashboard}
              isRtl={isRtl}
              isAuthenticated={Boolean(user)}
              onDeleteMeal={handleDeleteMeal}
              onEditMeal={handleEditMeal}
              onToggleActivity={handleToggleActivity}
              onRequireAuth={() => setShowAuthGate(true)}
              busyActivityCategory={busyActivityCategory}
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
          <div className="mizan-surface-enter w-full max-w-md rounded-3xl bg-white p-6 shadow-xl space-y-4 text-center">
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
      <ReportIssueModal
        key={`${reportModal.open}-${reportModal.mode}-${reportModal.category}-${reportModal.feature}`}
        isOpen={reportModal.open}
        isRtl={isRtl}
        initialMode={reportModal.mode}
        defaultCategory={reportModal.category}
        defaultFeature={reportModal.feature}
        contextSnippet={reportModal.contextSnippet}
        isAuthenticated={Boolean(user)}
        onClose={() => setReportModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
