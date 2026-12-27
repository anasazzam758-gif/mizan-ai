import { db } from "@/db";
import { sql } from "drizzle-orm";

interface Bucket {
  count: number;
  resetAt: number;
}

const store = new Map<string, Bucket>();
const MAX_STORE_SIZE = 5000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

function pruneExpired(now: number) {
  if (store.size < MAX_STORE_SIZE) return;
  for (const [k, v] of store.entries()) {
    if (v.resetAt <= now) store.delete(k);
  }
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  pruneExpired(now);

  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSec: 0,
  };
}

export async function checkRateLimitDistributed(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  try {
    const resetAtIso = new Date(Date.now() + windowMs).toISOString();
    const res = await db.execute(sql`
      INSERT INTO mizan_rate_limits (key, count, reset_at)
      VALUES (${key}, 1, ${resetAtIso}::timestamptz)
      ON CONFLICT (key) DO UPDATE SET
        count = CASE
          WHEN mizan_rate_limits.reset_at <= NOW() THEN 1
          ELSE mizan_rate_limits.count + 1
        END,
        reset_at = CASE
          WHEN mizan_rate_limits.reset_at <= NOW() THEN ${resetAtIso}::timestamptz
          ELSE mizan_rate_limits.reset_at
        END
      RETURNING count, EXTRACT(EPOCH FROM (reset_at - NOW()))::int AS retry_after_sec;
    `);

    const row = (res.rows?.[0] ?? null) as
      | { count: number; retry_after_sec: number }
      | null;

    if (!row) {
      return checkRateLimit(key, maxRequests, windowMs);
    }

    const count = Number(row.count);
    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Number(row.retry_after_sec || 1)),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSec: 0,
    };
  } catch {
    // Fallback to in-memory limiter if DB temporarily fails
    return checkRateLimit(key, maxRequests, windowMs);
  }
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}