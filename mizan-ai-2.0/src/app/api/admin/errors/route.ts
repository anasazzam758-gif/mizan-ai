import { NextResponse } from "next/server";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import {
  readRecentAppErrors,
  formatErrorsAsTextReport,
} from "@/lib/monitoring/error-tracker";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`admin:errors:u:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const url = new URL(req.url);
  const parsedDays = Number(url.searchParams.get("days") ?? 7);
  const parsedLimit = Number(url.searchParams.get("limit") ?? 100);
  const format = (url.searchParams.get("format") || "json").toLowerCase();
  const route = url.searchParams.get("route") || undefined;

  const days = Number.isFinite(parsedDays) ? Math.min(90, Math.max(1, Math.floor(parsedDays))) : 7;
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(500, Math.max(1, Math.floor(parsedLimit)))
    : 100;

  const errors = await readRecentAppErrors({ days, limit, route });

  if (format === "txt") {
    const today = new Date().toISOString().slice(0, 10);
    const body = formatErrorsAsTextReport(errors, days);
    return new NextResponse(body, {
      status: 200,
      headers: {
        ...NO_STORE,
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="mizan-errors-${today}.txt"`,
      },
    });
  }

  return NextResponse.json({ errors, count: errors.length, days }, { headers: NO_STORE });
}
