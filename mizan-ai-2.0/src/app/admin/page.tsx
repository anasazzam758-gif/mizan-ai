"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MizanLogo } from "@/components/MizanLogo";

interface AdminFood {
  id: string;
  name: string;
  nameAr: string | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

interface AdminErrorEntry {
  id: string;
  createdAt: string;
  route: string;
  errorCode: string;
  statusCode: number;
  message: string;
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  guestSessionId: string | null;
  requestId: string;
  ipAddress: string | null;
}

interface AdminUserSubmission {
  id: string;
  reportCode: string;
  createdAt: string;
  submissionType: "feedback" | "contact" | "error_report";
  status: "open" | "investigating" | "resolved" | "dismissed" | "new" | "in_review" | "archived";
  severity: "low" | "medium" | "high" | "critical";
  category: string;
  subject: string | null;
  feature: string | null;
  pagePath: string | null;
  description: string;
  expectedBehavior: string | null;
  actualBehavior: string | null;
  appVersion: string | null;
  browserInfo: string | null;
  correlationId: string | null;
  contactEmail: string | null;
  userEmail: string | null;
  userName: string | null;
  adminNote: string | null;
  aiQualityCandidate: boolean;
  improvementTask: "none" | "pending_review" | "approved_food_update" | "approved_prompt_eval" | "rejected";
  similarCount: number;
  affectedUsersCount: number;
}

export default function AdminPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [foods, setFoods] = useState<AdminFood[]>([]);
  const [appErrors, setAppErrors] = useState<AdminErrorEntry[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<AdminUserSubmission[]>([]);
  const [errorReports, setErrorReports] = useState<AdminUserSubmission[]>([]);
  const [notifStats, setNotifStats] = useState<{
    engineHealth: {
      vapidConfigured: boolean;
      activeSubscriptions: number;
      expiredSubscriptions: number;
      subscribedUsers: number;
      totalDeliveries: number;
      failedDeliveries: number;
      failureRatePct: number;
      unexpectedFrequencyUsers: { userHash: string; sent24h: number }[];
    };
    categories: { category: string; count: number; readCount: number }[];
    recentFailures: {
      id: string;
      channel: string;
      status: string;
      httpStatus: number | null;
      errorMessage: string | null;
      attempts: number;
      createdAt: string;
    }[];
  } | null>(null);
  const [annKey, setAnnKey] = useState("");
  const [annTitleAr, setAnnTitleAr] = useState("");
  const [annBodyAr, setAnnBodyAr] = useState("");
  const [annTitleEn, setAnnTitleEn] = useState("");
  const [annBodyEn, setAnnBodyEn] = useState("");
  const [annMsg, setAnnMsg] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<"users" | "feedback" | "errors" | "notifications">("users");
  const [usersActivity, setUsersActivity] = useState<
    Array<{
      id: string;
      name: string;
      role: string;
      createdAt: string;
      lastActiveAt: string | null;
      conversationsCount: number;
      messagesCount: number;
      mealsCount: number;
      activitiesCount: number;
      reportsCount: number;
      activeDays30d: number;
      estimatedMinutes: number;
      pushEnabled: boolean;
      featuresUsed: string[];
    }>
  >([]);
  const [pushActionMsg, setPushActionMsg] = useState<string | null>(null);
  const [pushActionBusy, setPushActionBusy] = useState(false);
  const [errorDays, setErrorDays] = useState<number>(7);
  const [err, setErr] = useState<string | null>(null);
  const [foodMsg, setFoodMsg] = useState<string | null>(null);

  // Filters for Section A (Feedback & Contact)
  const [fbSearch, setFbSearch] = useState("");
  const [fbTypeFilter, setFbTypeFilter] = useState<"all" | "feedback" | "contact">("all");
  const [fbStatusFilter, setFbStatusFilter] = useState<string>("all");

  // Filters for Section B (Error Reports & Incidents)
  const [incSearch, setIncSearch] = useState("");
  const [incSeverityFilter, setIncSeverityFilter] = useState<string>("all");
  const [incStatusFilter, setIncStatusFilter] = useState<string>("all");

  // Draft internal admin notes keyed by report id
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Food create form state
  const [newId, setNewId] = useState("");
  const [newNameEn, setNewNameEn] = useState("");
  const [newNameAr, setNewNameAr] = useState("");
  const [newCalories, setNewCalories] = useState("150");
  const [newProtein, setNewProtein] = useState("10");
  const [newCarbs, setNewCarbs] = useState("15");
  const [newFat, setNewFat] = useState("5");

  async function loadAdminData() {
    try {
      const r = await fetch("/api/admin/overview");
      if (!r.ok) {
        throw new Error(r.status === 401 ? "Sign in required (Admin Only)" : "Access Denied (Admin Only)");
      }
      const overview = await r.json();
      setData(overview);

      const [fRes, eRes, fbRes, incRes, nRes, uActRes] = await Promise.all([
        fetch("/api/admin/foods"),
        fetch(`/api/admin/errors?days=${errorDays}&limit=100`),
        fetch(`/api/admin/reports?type=feedback_and_contact&days=${Math.max(30, errorDays)}&limit=150`),
        fetch(`/api/admin/reports?type=error_report&days=${Math.max(30, errorDays)}&limit=150`),
        fetch(`/api/admin/notifications?days=${errorDays}`),
        fetch("/api/admin/users-activity"),
      ]);
      if (fRes.ok) {
        const fData = await fRes.json();
        setFoods(fData.foods || []);
      }
      if (eRes.ok) {
        const eData = await eRes.json();
        setAppErrors(eData.errors || []);
      }
      if (fbRes.ok) {
        const fbData = await fbRes.json();
        setFeedbackItems(fbData.reports || []);
      }
      if (incRes.ok) {
        const incData = await incRes.json();
        setErrorReports(incData.reports || []);
      }
      if (nRes.ok) {
        setNotifStats(await nRes.json());
      }
      if (uActRes.ok) {
        const uActData = await uActRes.json();
        setUsersActivity(uActData.users || []);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Access Denied");
    }
  }

  useEffect(() => {
    loadAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorDays]);

  async function handleCreateFood(e: React.FormEvent) {
    e.preventDefault();
    setFoodMsg(null);
    const res = await fetch("/api/admin/foods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: newId.trim().toLowerCase(),
        nameEn: newNameEn.trim(),
        nameAr: newNameAr.trim(),
        caloriesKcal: Number(newCalories),
        proteinG: Number(newProtein),
        carbsG: Number(newCarbs),
        fatG: Number(newFat),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFoodMsg(d.error || "Failed to add food.");
      return;
    }
    setFoodMsg("Food entry added.");
    setNewId("");
    setNewNameEn("");
    setNewNameAr("");
    loadAdminData();
  }

  async function handleDeleteFood(id: string) {
    const res = await fetch(`/api/admin/foods?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setFoods((prev) => prev.filter((f) => f.id !== id));
    }
  }

  async function handleUpdateSubmission(
    item: AdminUserSubmission,
    patch: {
      status?: AdminUserSubmission["status"];
      severity?: AdminUserSubmission["severity"];
      adminNote?: string;
      improvementTask?: AdminUserSubmission["improvementTask"];
    }
  ) {
    setSavingId(item.id);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          status: patch.status ?? item.status,
          severity: patch.severity ?? item.severity,
          adminNote: patch.adminNote !== undefined ? patch.adminNote : item.adminNote,
          improvementTask: patch.improvementTask ?? item.improvementTask,
        }),
      });
      if (res.ok) {
        const d = await res.json();
        const updated: AdminUserSubmission = {
          ...item,
          ...d.report,
          similarCount: item.similarCount,
          affectedUsersCount: item.affectedUsersCount,
        };
        if (item.submissionType === "error_report") {
          setErrorReports((prev) => prev.map((r) => (r.id === item.id ? updated : r)));
        } else {
          setFeedbackItems((prev) => prev.map((r) => (r.id === item.id ? updated : r)));
        }
      }
    } finally {
      setSavingId(null);
    }
  }

  const filteredFeedback = useMemo(() => {
    const q = fbSearch.trim().toLowerCase();
    return feedbackItems.filter((item) => {
      if (fbTypeFilter !== "all" && item.submissionType !== fbTypeFilter) return false;
      if (fbStatusFilter !== "all" && item.status !== fbStatusFilter) return false;
      if (q) {
        const hay = `${item.reportCode} ${item.subject || ""} ${item.description} ${item.category} ${item.userEmail || ""} ${item.userName || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [feedbackItems, fbSearch, fbTypeFilter, fbStatusFilter]);

  const filteredIncidents = useMemo(() => {
    const q = incSearch.trim().toLowerCase();
    return errorReports.filter((item) => {
      if (incSeverityFilter !== "all" && item.severity !== incSeverityFilter) return false;
      if (incStatusFilter !== "all" && item.status !== incStatusFilter) return false;
      if (q) {
        const hay = `${item.reportCode} ${item.description} ${item.category} ${item.pagePath || ""} ${item.feature || ""} ${item.userEmail || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [errorReports, incSearch, incSeverityFilter, incStatusFilter]);

  return (
    <div className="min-h-screen bg-off-white p-4 sm:p-6">
      <main className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <h1 className="text-lg font-extrabold">Mizanak Admin Monitoring</h1>
          </Link>
          <div className="flex items-center gap-4 text-xs font-bold">
            <Link href="/about" className="text-dark-green/80 hover:text-primary-green hover:underline">
              About Page
            </Link>
            <Link href="/" className="text-primary-green hover:underline">
              Back to App
            </Link>
          </div>
        </header>

        {err ? (
          <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 p-6 text-sm font-bold text-red-800">
            {err}
          </div>
        ) : !data ? (
          <p role="status" className="text-sm text-dark-green/75">Loading metrics...</p>
        ) : (
          <>
            {/* Overview Metrics */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl bg-white border border-border-warm p-5">
                <p className="text-xs text-dark-green/75">Users</p>
                <p className="text-2xl font-extrabold tabular-nums">{String(data.usersCount)}</p>
              </div>
              <div className="rounded-2xl bg-white border border-border-warm p-5">
                <p className="text-xs text-dark-green/75">Logged Meals / Chats</p>
                <p className="text-2xl font-extrabold tabular-nums">
                  {String(data.mealsCount)} · {String(data.conversationsCount)}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-border-warm p-5">
                <p className="text-xs text-dark-green/75">Feedback &amp; Contact</p>
                <p className="text-2xl font-extrabold text-primary-green tabular-nums">{feedbackItems.length}</p>
              </div>
              <div className="rounded-2xl bg-white border border-border-warm p-5">
                <p className="text-xs text-dark-green/75">Error Reports / Auto Logs</p>
                <p className="text-2xl font-extrabold text-accent-orange-hover tabular-nums">
                  {errorReports.length} · {appErrors.length}
                </p>
              </div>
            </div>

            {/* Separated Navigation Between User Activity, Feedback & Contact, Technical Errors, and Notifications */}
            <div
              role="tablist"
              aria-label="Admin Support & Incident Management Sections"
              className="flex flex-wrap items-center gap-2 border-b border-border-warm pb-3"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activePanel === "users"}
                onClick={() => setActivePanel("users")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  activePanel === "users"
                    ? "bg-primary-green text-white"
                    : "bg-white border border-border-warm text-dark-green hover:bg-off-white"
                }`}
              >
                👥 نشاط المستخدمين ({usersActivity.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activePanel === "feedback"}
                onClick={() => setActivePanel("feedback")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  activePanel === "feedback"
                    ? "bg-dark-green text-white"
                    : "bg-white border border-border-warm text-dark-green hover:bg-off-white"
                }`}
              >
                💬 الآراء والمديح والتواصل ({feedbackItems.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activePanel === "errors"}
                onClick={() => setActivePanel("errors")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  activePanel === "errors"
                    ? "bg-accent-orange text-white"
                    : "bg-white border border-border-warm text-dark-green hover:bg-off-white"
                }`}
              >
                🚨 الشكاوى والأخطاء ({errorReports.length + appErrors.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activePanel === "notifications"}
                onClick={() => setActivePanel("notifications")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  activePanel === "notifications"
                    ? "bg-primary-green text-white"
                    : "bg-white border border-border-warm text-dark-green hover:bg-off-white"
                }`}
              >
                🔔 صحة الإشعارات والـ Push ({notifStats?.engineHealth.activeSubscriptions ?? 0} جهاز)
              </button>
              <button
                type="button"
                onClick={() => loadAdminData()}
                className="ms-auto rounded-xl border border-border-warm bg-white px-3 py-2 text-xs font-bold text-dark-green hover:bg-off-white cursor-pointer"
              >
                تحديث الكل
              </button>
            </div>

            {/* SECTION 0 — PRIVACY-SAFE USER ENGAGEMENT & ACTIVITY OVERVIEW */}
            {activePanel === "users" && (
              <section
                aria-label="Privacy-Safe User Activity Overview"
                className="rounded-3xl bg-white border border-border-warm p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-dark-green">
                      نشاط المستخدمين وتفاعلهم على الموقع (مع احترام كامل للخصوصية)
                    </h2>
                    <p className="text-xs text-dark-green/75">
                      يعرض الاسم، آخر ظهور، الوقت التقديري للتفاعل، عدد الأيام النشطة، والأقسام المستخدمة فقط — بدون أي دخول لبياناتهم الصحية أو محادثاتهم الخاصة.
                    </p>
                  </div>
                </div>

                {usersActivity.length === 0 ? (
                  <p className="rounded-xl border border-border-warm bg-off-white p-4 text-xs text-dark-green/75">
                    لا توجد بيانات مستخدمين بعد.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start border-collapse">
                      <thead>
                        <tr className="border-b border-border-warm text-dark-green/75">
                          <th className="py-2.5 pe-3 text-start font-extrabold">المستخدم</th>
                          <th className="py-2.5 px-3 text-start font-extrabold">آخر نشاط</th>
                          <th className="py-2.5 px-3 text-start font-extrabold">وقت التفاعل التقديري</th>
                          <th className="py-2.5 px-3 text-start font-extrabold">الأيام النشطة (30ي)</th>
                          <th className="py-2.5 px-3 text-start font-extrabold">ماذا يستخدم؟</th>
                          <th className="py-2.5 ps-3 text-start font-extrabold">الإشعارات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-warm/70">
                        {usersActivity.map((u) => {
                          const hrs = Math.floor(u.estimatedMinutes / 60);
                          const mins = u.estimatedMinutes % 60;
                          const timeStr =
                            u.estimatedMinutes === 0
                              ? "جديد (0 د)"
                              : hrs > 0
                              ? `${hrs} س ${mins} د`
                              : `${mins} دقيقة`;
                          return (
                            <tr key={u.id} className="hover:bg-off-white/60">
                              <td className="py-3 pe-3">
                                <p className="font-extrabold text-dark-green">{u.name}</p>
                                <span className="inline-block rounded-full bg-off-white border border-border-warm px-2 py-0.5 text-[10px] font-bold text-dark-green/75">
                                  {u.role}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-dark-green/80 tabular-nums">
                                {u.lastActiveAt
                                  ? new Date(u.lastActiveAt).toLocaleString()
                                  : "—"}
                              </td>
                              <td className="py-3 px-3 font-extrabold text-primary-green tabular-nums">
                                {timeStr}
                              </td>
                              <td className="py-3 px-3 font-bold text-dark-green tabular-nums">
                                {u.activeDays30d} / 30 يوم
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex flex-wrap gap-1">
                                  <span className="rounded-md bg-off-white border border-border-warm px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                                    محادثات: {u.conversationsCount} ({u.messagesCount} رسالة)
                                  </span>
                                  <span className="rounded-md bg-off-white border border-border-warm px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                                    وجبات: {u.mealsCount}
                                  </span>
                                  <span className="rounded-md bg-off-white border border-border-warm px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                                    تمارين: {u.activitiesCount}
                                  </span>
                                  {u.reportsCount > 0 && (
                                    <span className="rounded-md bg-orange-50 border border-accent-orange/30 px-1.5 py-0.5 text-[10px] font-bold text-accent-orange-hover tabular-nums">
                                      بلاغات/آراء: {u.reportsCount}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 ps-3">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    u.pushEnabled
                                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                      : "bg-zinc-100 text-zinc-700"
                                  }`}
                                >
                                  {u.pushEnabled ? "Push مفعّل ✓" : "غير مفعّل"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* SECTION A — FEEDBACK & CONTACT MESSAGES */}
            {activePanel === "feedback" && (
              <section
                aria-label="Feedback and Contact Messages"
                className="rounded-3xl bg-white border border-border-warm p-6 space-y-4"
              >
                {/* Quick Sentiment Summary (Praise vs Improvements vs Inquiries) */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 text-center">
                    <p className="text-[11px] font-bold text-emerald-900">💚 مديح وتجربة إيجابية</p>
                    <p className="mt-0.5 text-xl font-extrabold text-primary-green tabular-nums">
                      {feedbackItems.filter((f) => f.category === "positive_experience").length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border-warm bg-off-white p-3 text-center">
                    <p className="text-[11px] font-bold text-dark-green/80">💡 اقتراحات وتحسينات</p>
                    <p className="mt-0.5 text-xl font-extrabold text-dark-green tabular-nums">
                      {
                        feedbackItems.filter(
                          (f) =>
                            f.category === "feature_suggestion" ||
                            f.category === "improvement" ||
                            f.category === "something_missing"
                        ).length
                      }
                    </p>
                  </div>
                  <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-3 text-center">
                    <p className="text-[11px] font-bold text-accent-orange-hover">🚨 بلاغات مشاكل مفتوحة</p>
                    <p className="mt-0.5 text-xl font-extrabold text-accent-orange-hover tabular-nums">
                      {errorReports.filter((r) => r.status === "open" || r.status === "investigating").length}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-dark-green">
                      Feedback &amp; Contact Messages / آراء المستخدمين والتواصل ({filteredFeedback.length})
                    </h2>
                    <p className="text-xs text-dark-green/75">
                      Review suggestions, missing foods, and contact inquiries. Approved AI/food tasks remain manual &amp; controlled.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="search"
                      aria-label="Search feedback and contact messages"
                      value={fbSearch}
                      onChange={(e) => setFbSearch(e.target.value)}
                      placeholder="Search subject, text, user..."
                      className="rounded-xl border border-border-warm bg-off-white px-3 py-1.5 text-xs text-dark-green"
                    />
                    <select
                      aria-label="Filter by submission type"
                      value={fbTypeFilter}
                      onChange={(e) => setFbTypeFilter(e.target.value as "all" | "feedback" | "contact")}
                      className="rounded-xl border border-border-warm bg-off-white px-2.5 py-1.5 text-xs font-semibold text-dark-green"
                    >
                      <option value="all">All Types</option>
                      <option value="feedback">Feedback Only</option>
                      <option value="contact">Contact Us Only</option>
                    </select>
                    <select
                      aria-label="Filter feedback by status"
                      value={fbStatusFilter}
                      onChange={(e) => setFbStatusFilter(e.target.value)}
                      className="rounded-xl border border-border-warm bg-off-white px-2.5 py-1.5 text-xs font-semibold text-dark-green"
                    >
                      <option value="all">All Statuses</option>
                      <option value="new">New</option>
                      <option value="in_review">In Review</option>
                      <option value="resolved">Resolved</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>

                {filteredFeedback.length === 0 ? (
                  <p className="rounded-xl border border-border-warm bg-off-white p-4 text-xs text-dark-green/75">
                    No feedback or contact messages match the current filter.
                  </p>
                ) : (
                  <div className="divide-y divide-border-warm max-h-[32rem] overflow-y-auto">
                    {filteredFeedback.map((item) => (
                      <article key={item.id} className="py-4 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 font-extrabold ${
                                item.submissionType === "contact"
                                  ? "bg-dark-green/10 text-dark-green"
                                  : "bg-primary-green/15 text-primary-green"
                              }`}
                            >
                              {item.submissionType === "contact" ? "CONTACT" : "FEEDBACK"}
                            </span>
                            <span className="font-mono font-bold text-dark-green">{item.reportCode}</span>
                            <span className="rounded-md bg-off-white border border-border-warm px-2 py-0.5 font-semibold text-dark-green/80">
                              {item.category}
                            </span>
                            {item.similarCount > 1 && (
                              <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-bold text-amber-900">
                                Recurring ×{item.similarCount}
                              </span>
                            )}
                            {item.aiQualityCandidate && (
                              <span className="rounded-md bg-accent-orange/15 px-2 py-0.5 font-bold text-accent-orange-hover">
                                AI/Data Review Candidate
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label={`Status for ${item.reportCode}`}
                              value={item.status}
                              disabled={savingId === item.id}
                              onChange={(e) =>
                                handleUpdateSubmission(item, {
                                  status: e.target.value as AdminUserSubmission["status"],
                                })
                              }
                              className="rounded-lg border border-border-warm bg-off-white px-2 py-1 text-[11px] font-bold text-dark-green"
                            >
                              <option value="new">New</option>
                              <option value="in_review">In Review</option>
                              <option value="resolved">Resolved</option>
                              <option value="archived">Archived</option>
                            </select>
                            {item.aiQualityCandidate && (
                              <select
                                aria-label={`AI improvement task for ${item.reportCode}`}
                                value={item.improvementTask}
                                disabled={savingId === item.id}
                                onChange={(e) =>
                                  handleUpdateSubmission(item, {
                                    improvementTask: e.target.value as AdminUserSubmission["improvementTask"],
                                  })
                                }
                                className="rounded-lg border border-primary-green/30 bg-white px-2 py-1 text-[11px] font-bold text-primary-green"
                              >
                                <option value="pending_review">AI Task: Pending Review</option>
                                <option value="approved_food_update">Approve: Food DB Update</option>
                                <option value="approved_prompt_eval">Approve: Prompt/Eval Update</option>
                                <option value="rejected">Reject (Opinion Only)</option>
                                <option value="none">None</option>
                              </select>
                            )}
                          </div>
                        </div>

                        {item.subject && (
                          <p className="font-extrabold text-dark-green">{item.subject}</p>
                        )}
                        <p className="rounded-xl bg-off-white px-3 py-2 text-dark-green leading-relaxed">
                          {item.description}
                        </p>
                        <p className="text-[11px] text-dark-green/75">
                          <span className="font-semibold">From:</span>{" "}
                          {item.userEmail
                            ? `${item.userName || "User"} <${item.userEmail}>`
                            : item.contactEmail
                            ? `Guest <${item.contactEmail}>`
                            : "Anonymous Guest"}{" "}
                          · {new Date(item.createdAt).toLocaleString()}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            aria-label={`Internal admin note for ${item.reportCode}`}
                            value={noteDrafts[item.id] ?? item.adminNote ?? ""}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder="Internal admin note..."
                            className="flex-1 min-w-[200px] rounded-lg border border-border-warm bg-white px-2.5 py-1 text-[11px] text-dark-green"
                          />
                          <button
                            type="button"
                            disabled={savingId === item.id}
                            onClick={() =>
                              handleUpdateSubmission(item, {
                                adminNote: noteDrafts[item.id] ?? item.adminNote ?? "",
                              })
                            }
                            className="rounded-lg bg-dark-green px-3 py-1 text-[11px] font-bold text-white hover:bg-primary-green cursor-pointer disabled:opacity-60"
                          >
                            Save Note
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* SECTION B — ERROR REPORTS & TECHNICAL INCIDENTS */}
            {activePanel === "errors" && (
              <div className="space-y-6">
                <section
                  aria-label="User-Reported Technical Incidents"
                  className="rounded-3xl bg-white border border-border-warm p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-extrabold text-dark-green">
                        Technical Error Reports / البلاغات التقنية ({filteredIncidents.length})
                      </h2>
                      <p className="text-xs text-dark-green/75">
                        User-submitted problem reports with route, browser context, recurrence counts, and controlled AI triage.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="search"
                        aria-label="Search error reports"
                        value={incSearch}
                        onChange={(e) => setIncSearch(e.target.value)}
                        placeholder="Search error, route, ID..."
                        className="rounded-xl border border-border-warm bg-off-white px-3 py-1.5 text-xs text-dark-green"
                      />
                      <select
                        aria-label="Filter incidents by severity"
                        value={incSeverityFilter}
                        onChange={(e) => setIncSeverityFilter(e.target.value)}
                        className="rounded-xl border border-border-warm bg-off-white px-2.5 py-1.5 text-xs font-semibold text-dark-green"
                      >
                        <option value="all">All Severities</option>
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                      </select>
                      <select
                        aria-label="Filter incidents by status"
                        value={incStatusFilter}
                        onChange={(e) => setIncStatusFilter(e.target.value)}
                        className="rounded-xl border border-border-warm bg-off-white px-2.5 py-1.5 text-xs font-semibold text-dark-green"
                      >
                        <option value="all">All Statuses</option>
                        <option value="open">Open</option>
                        <option value="investigating">Investigating</option>
                        <option value="resolved">Resolved</option>
                        <option value="dismissed">Dismissed</option>
                      </select>
                    </div>
                  </div>

                  {filteredIncidents.length === 0 ? (
                    <p className="rounded-xl border border-border-warm bg-off-white p-4 text-xs text-dark-green/75">
                      No technical error reports match the current filter.
                    </p>
                  ) : (
                    <div className="divide-y divide-border-warm max-h-[28rem] overflow-y-auto">
                      {filteredIncidents.map((rep) => (
                        <article key={rep.id} className="py-4 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-accent-orange/15 px-2 py-0.5 font-mono font-extrabold text-accent-orange-hover">
                                {rep.reportCode}
                              </span>
                              <span className="rounded-md bg-red-50 border border-red-200 px-2 py-0.5 font-extrabold uppercase text-red-800">
                                {rep.severity}
                              </span>
                              <span className="font-bold text-dark-green">{rep.category}</span>
                              {rep.pagePath && (
                                <span className="font-mono text-[11px] text-dark-green/75">{rep.pagePath}</span>
                              )}
                              {rep.similarCount > 1 && (
                                <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-bold text-amber-900">
                                  ×{rep.similarCount} occurrences
                                </span>
                              )}
                              {rep.affectedUsersCount > 1 && (
                                <span className="rounded-md bg-red-50 border border-red-200 px-2 py-0.5 font-bold text-red-800">
                                  {rep.affectedUsersCount} users affected
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                aria-label={`Severity for ${rep.reportCode}`}
                                value={rep.severity}
                                disabled={savingId === rep.id}
                                onChange={(e) =>
                                  handleUpdateSubmission(rep, {
                                    severity: e.target.value as AdminUserSubmission["severity"],
                                  })
                                }
                                className="rounded-lg border border-border-warm bg-off-white px-2 py-1 text-[11px] font-bold text-dark-green"
                              >
                                <option value="low">Low</option>
                                <option value="medium">Medium</option>
                                <option value="high">High</option>
                                <option value="critical">Critical</option>
                              </select>
                              <select
                                aria-label={`Status for ${rep.reportCode}`}
                                value={rep.status}
                                disabled={savingId === rep.id}
                                onChange={(e) =>
                                  handleUpdateSubmission(rep, {
                                    status: e.target.value as AdminUserSubmission["status"],
                                  })
                                }
                                className="rounded-lg border border-border-warm bg-off-white px-2 py-1 text-[11px] font-bold text-dark-green"
                              >
                                <option value="open">Open</option>
                                <option value="investigating">Investigating</option>
                                <option value="resolved">Resolved</option>
                                <option value="dismissed">Dismissed</option>
                              </select>
                            </div>
                          </div>

                          <p className="rounded-xl bg-off-white px-3 py-2 text-dark-green leading-relaxed">
                            {rep.description}
                          </p>

                          {(rep.expectedBehavior || rep.actualBehavior) && (
                            <div className="grid gap-2 sm:grid-cols-2 text-[11px]">
                              {rep.expectedBehavior && (
                                <p className="rounded-lg border border-border-warm bg-white px-2.5 py-1.5">
                                  <span className="font-bold text-primary-green">Expected:</span> {rep.expectedBehavior}
                                </p>
                              )}
                              {rep.actualBehavior && (
                                <p className="rounded-lg border border-border-warm bg-white px-2.5 py-1.5">
                                  <span className="font-bold text-red-700">Actual:</span> {rep.actualBehavior}
                                </p>
                              )}
                            </div>
                          )}

                          <p className="text-[11px] text-dark-green/75">
                            <span className="font-semibold">User:</span>{" "}
                            {rep.userEmail ? `${rep.userName || "User"} <${rep.userEmail}>` : "Guest"} ·{" "}
                            <span className="font-semibold">Context:</span> v{rep.appVersion || "2.0.0"} ·{" "}
                            {rep.browserInfo || "unknown browser"} · {new Date(rep.createdAt).toLocaleString()}
                          </p>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <input
                              type="text"
                              aria-label={`Internal admin note for ${rep.reportCode}`}
                              value={noteDrafts[rep.id] ?? rep.adminNote ?? ""}
                              onChange={(e) =>
                                setNoteDrafts((prev) => ({ ...prev, [rep.id]: e.target.value }))
                              }
                              placeholder="Investigation note..."
                              className="flex-1 min-w-[200px] rounded-lg border border-border-warm bg-white px-2.5 py-1 text-[11px] text-dark-green"
                            />
                            {rep.aiQualityCandidate && (
                              <select
                                aria-label={`AI quality task for ${rep.reportCode}`}
                                value={rep.improvementTask}
                                disabled={savingId === rep.id}
                                onChange={(e) =>
                                  handleUpdateSubmission(rep, {
                                    improvementTask: e.target.value as AdminUserSubmission["improvementTask"],
                                  })
                                }
                                className="rounded-lg border border-primary-green/30 bg-white px-2 py-1 text-[11px] font-bold text-primary-green"
                              >
                                <option value="pending_review">AI Task: Pending</option>
                                <option value="approved_food_update">Approve: Food DB</option>
                                <option value="approved_prompt_eval">Approve: Prompt/Eval</option>
                                <option value="rejected">Reject</option>
                                <option value="none">None</option>
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={savingId === rep.id}
                              onClick={() =>
                                handleUpdateSubmission(rep, {
                                  adminNote: noteDrafts[rep.id] ?? rep.adminNote ?? "",
                                })
                              }
                              className="rounded-lg bg-dark-green px-3 py-1 text-[11px] font-bold text-white hover:bg-primary-green cursor-pointer disabled:opacity-60"
                            >
                              Save Note
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>

                {/* Automatic Server Error Monitor */}
                <section
                  aria-label="Automatic Server Error Logs"
                  className="rounded-3xl bg-white border border-border-warm p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-extrabold text-dark-green">
                        Automatic Server Error Monitor / سجل أخطاء السيرفر التلقائي ({appErrors.length})
                      </h2>
                      <p className="text-xs text-dark-green/75">
                        Persistent server exceptions recorded automatically across APIs (all secrets redacted).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Error log window"
                        value={errorDays}
                        onChange={(e) => setErrorDays(Number(e.target.value))}
                        className="rounded-xl border border-border-warm bg-off-white px-3 py-1.5 text-xs font-semibold text-dark-green"
                      >
                        <option value={1}>Last 24 hours</option>
                        <option value={7}>Last 7 days</option>
                        <option value={30}>Last 30 days</option>
                      </select>
                      <a
                        href={`/api/admin/errors?days=${errorDays}&limit=300&format=txt`}
                        className="rounded-xl bg-primary-green px-3.5 py-1.5 text-xs font-bold text-white hover:bg-dark-green"
                      >
                        Download Log (.txt)
                      </a>
                    </div>
                  </div>

                  {appErrors.length === 0 ? (
                    <p className="rounded-xl border border-border-warm bg-off-white p-4 text-xs text-dark-green/75">
                      No server errors recorded in the last {errorDays} day(s).
                    </p>
                  ) : (
                    <div className="divide-y divide-border-warm max-h-80 overflow-y-auto">
                      {appErrors.map((item) => (
                        <div key={item.id} className="py-3 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-red-50 border border-red-200 px-2 py-0.5 font-extrabold text-red-800">
                                {item.statusCode} · {item.errorCode}
                              </span>
                              <span className="font-bold text-dark-green">{item.route}</span>
                            </div>
                            <span className="text-[11px] text-dark-green/70 tabular-nums">
                              {new Date(item.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-dark-green/85">
                            <span className="font-semibold">User:</span>{" "}
                            {item.userEmail
                              ? `${item.userName || "User"} <${item.userEmail}>`
                              : item.userId
                              ? item.userId
                              : item.guestSessionId
                              ? `Guest (${item.guestSessionId})`
                              : "Anonymous / Guest"}
                          </p>
                          <p className="rounded-lg bg-off-white px-2.5 py-1.5 font-mono text-[11px] text-red-900 break-words">
                            {item.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* SECTION C — SMART NOTIFICATIONS & PUSH HEALTH MANAGEMENT */}
            {activePanel === "notifications" && (
              <div className="space-y-6">
                <section
                  aria-label="Notification Engine Health and Delivery Metrics"
                  className="rounded-3xl bg-white border border-border-warm p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-dark-green">
                        Smart Notification &amp; Web Push Health / صحة محرك الإشعارات
                      </h2>
                      <p className="text-xs text-dark-green/75">
                        Privacy-safe aggregated delivery statistics, active subscriptions, and frequency anomaly monitoring (no PII exposed).
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        notifStats?.engineHealth.vapidConfigured
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      VAPID Push: {notifStats?.engineHealth.vapidConfigured ? "Configured" : "In-App Only (Keys Not Set)"}
                    </span>
                  </div>

                  {/* Direct Live Push Test & Manual Smart Dispatch Controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={pushActionBusy}
                      onClick={async () => {
                        setPushActionBusy(true);
                        setPushActionMsg(null);
                        try {
                          const r = await fetch("/api/notifications/push", { method: "PUT" });
                          const d = await r.json().catch(() => ({}));
                          if (r.ok && d.ok) {
                            setPushActionMsg(`✅ تم إرسال إشعار تجريبي إلى ${d.sentCount} جهاز بنجاح (HTTP ${d.httpStatus || 201})!`);
                          } else {
                            setPushActionMsg(`⚠️ لم يُرسل Push: ${d.error || "تأكد من تفعيل إشعارات الجهاز من /profile أولاً"} (الأجهزة النشطة: ${d.activeSubscriptions ?? 0})`);
                          }
                          loadAdminData();
                        } catch {
                          setPushActionMsg("تعذر الاتصال بالخادم.");
                        } finally {
                          setPushActionBusy(false);
                        }
                      }}
                      className="rounded-xl bg-primary-green px-3.5 py-2 text-xs font-bold text-white hover:bg-dark-green transition cursor-pointer disabled:opacity-60"
                    >
                      📱 إرسال إشعار تجريبي لهاتفي الآن
                    </button>
                    <button
                      type="button"
                      disabled={pushActionBusy}
                      onClick={async () => {
                        setPushActionBusy(true);
                        setPushActionMsg(null);
                        try {
                          const r = await fetch("/api/notifications/dispatch", { method: "POST" });
                          const d = await r.json().catch(() => ({}));
                          if (r.ok) {
                            setPushActionMsg(`✅ تم تشغيل فحص الإشعارات: فُحص ${d.evaluatedUsers} مستخدم، أُنشئ ${d.notificationsCreated} إشعار، وأُرسل ${d.pushDelivered} Push!`);
                          } else {
                            setPushActionMsg(`⚠️ تعذر التشغيل: ${d.error || r.status}`);
                          }
                          loadAdminData();
                        } catch {
                          setPushActionMsg("تعذر الاتصال بالخادم.");
                        } finally {
                          setPushActionBusy(false);
                        }
                      }}
                      className="rounded-xl border border-primary-green/40 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-dark-green hover:bg-emerald-100 transition cursor-pointer disabled:opacity-60"
                    >
                      🔔 تشغيل فحص وإرسال الإشعارات الذكية الآن
                    </button>
                  </div>
                  {pushActionMsg && (
                    <p role="status" className="rounded-xl border border-border-warm bg-off-white px-3.5 py-2 text-xs font-bold text-dark-green">
                      {pushActionMsg}
                    </p>
                  )}

                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="rounded-2xl border border-border-warm bg-off-white p-4">
                      <p className="text-xs text-dark-green/75">Total Deliveries ({errorDays}d)</p>
                      <p className="text-xl font-extrabold text-dark-green tabular-nums">
                        {notifStats?.engineHealth.totalDeliveries ?? 0}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-border-warm bg-off-white p-4">
                      <p className="text-xs text-dark-green/75">Failed / Expired</p>
                      <p className="text-xl font-extrabold text-accent-orange-hover tabular-nums">
                        {notifStats?.engineHealth.failedDeliveries ?? 0} ({notifStats?.engineHealth.failureRatePct ?? 0}%)
                      </p>
                    </div>
                    <div className="rounded-2xl border border-border-warm bg-off-white p-4">
                      <p className="text-xs text-dark-green/75">Active Push Subscriptions</p>
                      <p className="text-xl font-extrabold text-primary-green tabular-nums">
                        {notifStats?.engineHealth.activeSubscriptions ?? 0}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-border-warm bg-off-white p-4">
                      <p className="text-xs text-dark-green/75">High-Frequency Alerts</p>
                      <p className="text-xl font-extrabold text-dark-green tabular-nums">
                        {notifStats?.engineHealth.unexpectedFrequencyUsers.length ?? 0}
                      </p>
                    </div>
                  </div>

                  {notifStats && notifStats.categories.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-extrabold text-dark-green">Categories Breakdown</h3>
                      <div className="flex flex-wrap gap-2">
                        {notifStats.categories.map((c) => (
                          <span
                            key={c.category}
                            className="rounded-xl border border-border-warm bg-off-white px-3 py-1.5 text-xs font-semibold text-dark-green tabular-nums"
                          >
                            {c.category}: {c.count} sent ({c.readCount} read)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {notifStats && notifStats.recentFailures.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-extrabold text-red-800">Recent Delivery Failures</h3>
                      <div className="divide-y divide-border-warm max-h-48 overflow-y-auto rounded-xl border border-border-warm bg-off-white/50 px-3">
                        {notifStats.recentFailures.map((f) => (
                          <div key={f.id} className="py-2 text-xs flex flex-wrap justify-between gap-2">
                            <span className="font-bold text-red-800">
                              [{f.channel}] {f.status} {f.httpStatus ? `HTTP ${f.httpStatus}` : ""} — {f.errorMessage || "Error"}
                            </span>
                            <span className="text-[11px] text-dark-green/65">
                              {new Date(f.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* Approved System-Wide Announcement Form */}
                <section
                  aria-label="Send Approved System Announcement"
                  className="rounded-3xl bg-white border border-border-warm p-6 space-y-4"
                >
                  <div>
                    <h3 className="text-sm font-extrabold text-dark-green">
                      Send Approved System-Wide Announcement / إرسال إعلان رسمي للمستخدمين
                    </h3>
                    <p className="text-xs text-dark-green/75">
                      Idempotent via Announcement Key (duplicates are automatically prevented). Sent in each user&apos;s preferred language under account_system.
                    </p>
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setAnnMsg(null);
                      const res = await fetch("/api/admin/notifications", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          announcementKey: annKey.trim(),
                          titleAr: annTitleAr.trim(),
                          bodyAr: annBodyAr.trim(),
                          titleEn: annTitleEn.trim(),
                          bodyEn: annBodyEn.trim(),
                          actionUrl: "/",
                        }),
                      });
                      const d = await res.json().catch(() => ({}));
                      if (res.ok) {
                        setAnnMsg(`Sent to ${d.recipientCount ?? 0} user(s).`);
                        setAnnKey("");
                        setAnnTitleAr("");
                        setAnnBodyAr("");
                        setAnnTitleEn("");
                        setAnnBodyEn("");
                        loadAdminData();
                      } else {
                        setAnnMsg(d.error || "Failed to send announcement.");
                      }
                    }}
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    <input
                      required
                      value={annKey}
                      onChange={(e) => setAnnKey(e.target.value)}
                      placeholder="Unique key (e.g. release_v2_notify)"
                      className="sm:col-span-2 rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs"
                    />
                    <input
                      required
                      value={annTitleAr}
                      onChange={(e) => setAnnTitleAr(e.target.value)}
                      placeholder="العنوان بالعربية"
                      className="rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs"
                    />
                    <input
                      required
                      value={annTitleEn}
                      onChange={(e) => setAnnTitleEn(e.target.value)}
                      placeholder="English Title"
                      className="rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs"
                    />
                    <textarea
                      required
                      rows={2}
                      value={annBodyAr}
                      onChange={(e) => setAnnBodyAr(e.target.value)}
                      placeholder="نص الإعلان بالعربية..."
                      className="rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs"
                    />
                    <textarea
                      required
                      rows={2}
                      value={annBodyEn}
                      onChange={(e) => setAnnBodyEn(e.target.value)}
                      placeholder="English announcement body..."
                      className="rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs"
                    />
                    <div className="sm:col-span-2 flex items-center gap-3">
                      <button
                        type="submit"
                        className="rounded-xl bg-dark-green px-4 py-2 text-xs font-bold text-white hover:bg-primary-green cursor-pointer"
                      >
                        Publish System Announcement
                      </button>
                      {annMsg && <span className="text-xs font-bold text-primary-green">{annMsg}</span>}
                    </div>
                  </form>
                </section>
              </div>
            )}

            {/* Existing Food Database Management Section (preserved 100%) */}
            <section className="rounded-3xl bg-white border border-border-warm p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-dark-green">Food Database Management</h2>
                <span className="text-xs font-bold text-primary-green">
                  {String(data.foodsCount)} Foods · Gemini {data.geminiConfigured ? "Configured" : "Missing"}
                </span>
              </div>
              <form onSubmit={handleCreateFood} className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="admin-food-id" className="block text-xs font-bold mb-1">ID (kebab-case)</label>
                  <input id="admin-food-id" required value={newId} onChange={(e) => setNewId(e.target.value)} placeholder="custom-hummus-bowl" className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="admin-food-en" className="block text-xs font-bold mb-1">English Name</label>
                  <input id="admin-food-en" required value={newNameEn} onChange={(e) => setNewNameEn(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="admin-food-ar" className="block text-xs font-bold mb-1">Arabic Name</label>
                  <input id="admin-food-ar" required value={newNameAr} onChange={(e) => setNewNameAr(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="admin-food-kcal" className="block text-xs font-bold mb-1">Kcal / 100g</label>
                  <input id="admin-food-kcal" type="number" required value={newCalories} onChange={(e) => setNewCalories(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div>
                  <label htmlFor="admin-food-p" className="block text-xs font-bold mb-1">Protein (g)</label>
                  <input id="admin-food-p" type="number" step="0.1" required value={newProtein} onChange={(e) => setNewProtein(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="admin-food-c" className="block text-xs font-bold mb-1">Carbs (g)</label>
                    <input id="admin-food-c" type="number" step="0.1" required value={newCarbs} onChange={(e) => setNewCarbs(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                  </div>
                  <div>
                    <label htmlFor="admin-food-f" className="block text-xs font-bold mb-1">Fat (g)</label>
                    <input id="admin-food-f" type="number" step="0.1" required value={newFat} onChange={(e) => setNewFat(e.target.value)} className="w-full rounded-xl border border-border-warm bg-off-white px-3 py-2 text-xs" />
                  </div>
                </div>
                <div className="sm:col-span-3 flex items-center gap-3">
                  <button type="submit" className="rounded-xl bg-accent-orange px-4 py-2 text-xs font-bold text-white hover:bg-accent-orange-hover cursor-pointer">
                    Add Food Entry
                  </button>
                  {foodMsg && <span className="text-xs font-semibold text-primary-green">{foodMsg}</span>}
                </div>
              </form>

              <div className="divide-y divide-border-warm max-h-72 overflow-y-auto">
                {foods.slice(0, 15).map((f) => (
                  <div key={f.id} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <span className="font-bold text-dark-green">{f.name}</span>
                      {f.nameAr && <span className="ms-2 text-dark-green/75">{f.nameAr}</span>}
                      <span className="ms-2 text-dark-green/75">({f.calories ?? "—"} kcal)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFood(f.id)}
                      className="text-red-700 hover:underline font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
