"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MizanLogo } from "@/components/MizanLogo";

export default function AdminPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/overview")
      .then((r) => {
        if (!r.ok) throw new Error("Access Denied (Admin Only)");
        return r.json();
      })
      .then(setData)
      .catch((e) => setErr(e.message));
  }, []);

  return (
    <div className="min-h-screen bg-off-white p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <span>Mizan Admin Monitoring</span>
          </Link>
          <Link href="/" className="text-xs font-bold text-primary-green hover:underline">
            Back to App
          </Link>
        </div>

        {err ? (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-6 text-sm font-bold text-red-700">
            {err}
          </div>
        ) : !data ? (
          <p className="text-sm text-dark-green/60">Loading metrics...</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-white border border-border-warm p-5">
              <p className="text-xs text-dark-green/60">Users</p>
              <p className="text-2xl font-extrabold">{String(data.usersCount)}</p>
            </div>
            <div className="rounded-2xl bg-white border border-border-warm p-5">
              <p className="text-xs text-dark-green/60">Logged Meals</p>
              <p className="text-2xl font-extrabold">{String(data.mealsCount)}</p>
            </div>
            <div className="rounded-2xl bg-white border border-border-warm p-5">
              <p className="text-xs text-dark-green/60">Conversations</p>
              <p className="text-2xl font-extrabold">{String(data.conversationsCount)}</p>
            </div>
            <div className="rounded-2xl bg-white border border-border-warm p-5">
              <p className="text-xs text-dark-green/60">Gemini API Key</p>
              <p className="text-lg font-extrabold text-primary-green">
                {data.geminiConfigured ? "Configured" : "Missing"}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
