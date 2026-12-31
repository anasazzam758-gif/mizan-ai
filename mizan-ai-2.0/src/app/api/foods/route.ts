import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { listFoodsWithMeta } from "@/lib/nutrition/food-engine";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const PUBLIC_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
};

export async function GET(req: Request) {
  const ip = getClientIp(req);
  // Public read-only catalog uses fast in-memory rate limiting to avoid DB write-lock contention at scale
  const rl = checkRateLimit(`foods:ip:${ip}`, 120, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many food search requests." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").slice(0, 80);
  const parsedLimit = Number(url.searchParams.get("limit") ?? 24);
  const parsedOffset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number.isFinite(parsedLimit) ? Math.min(50, Math.max(1, Math.floor(parsedLimit))) : 24;
  const offset = Number.isFinite(parsedOffset) ? Math.max(0, Math.floor(parsedOffset)) : 0;

  const { foods, isSuggestion, matchConfidence } = await listFoodsWithMeta(q, limit, offset);
  const body = JSON.stringify({ foods, isSuggestion, matchConfidence });
  const etag = `W/"${createHash("sha1").update(body).digest("hex").slice(0, 16)}"`;

  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: { ...PUBLIC_CACHE_HEADERS, ETag: etag },
    });
  }

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...PUBLIC_CACHE_HEADERS,
      ETag: etag,
    },
  });
}
