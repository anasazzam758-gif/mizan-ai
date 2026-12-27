import { NextResponse } from "next/server";
import { listFoodsFromDb } from "@/lib/nutrition/food-engine";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";

export async function GET(req: Request) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitDistributed(`foods:ip:${ip}`, 60, 60 * 1000);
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

  const foods = await listFoodsFromDb(q, limit, offset);
  return NextResponse.json({ foods });
}
