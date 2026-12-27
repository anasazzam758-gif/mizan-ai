import { db } from "@/db";
import { sql } from "drizzle-orm";
import { logEvent } from "./logger";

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

export function resetInMemoryRateLimitStore() {
  store.clear();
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
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSec: 0 };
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
  const safeKey = key.slice(0, 180);
  try {
    const resetAtIso = new Date(Date.now() + windowMs).toISOString();
    const res = await db.execute(sql`
      INSERT INTO mizan_rate_limits (key, count, reset_at)
      VALUES (${safeKey}, 1, ${resetAtIso}::timestamptz)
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

    // Opportunistically prune expired rate-limit rows (~2% of calls) to prevent table bloat
    if (Math.random() < 0.02) {
      db.execute(
        sql`DELETE FROM mizan_rate_limits WHERE reset_at < NOW() - INTERVAL '1 hour';`
      ).catch(() => {});
    }

    const row = (res.rows?.[0] ?? null) as
      | { count: number; retry_after_sec: number }
      | null;

    if (!row) {
      return checkRateLimit(safeKey, maxRequests, windowMs);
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
  } catch (err) {
    logEvent("warn", "rate_limit_db_fallback", {
      bucketPrefix: safeKey.split(":")[0],
      reason: err instanceof Error ? err.message.slice(0, 120) : "db_unavailable",
    });
    return checkRateLimit(safeKey, maxRequests, windowMs);
  }
}

const IP_LIKE_REGEX = /^[0-9a-fA-F:.]{3,45}$/;

function sanitizeIp(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 45) return null;
  return IP_LIKE_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * Extracts client IP preferring trusted reverse-proxy headers (`x-vercel-forwarded-for`,
 * `cf-connecting-ip`, `x-real-ip`) over easily spoofable leftmost `x-forwarded-for`.
 */
export function getClientIp(req: Request): string {
  const vercelIp = sanitizeIp(req.headers.get("x-vercel-forwarded-for")?.split(",")[0] ?? null);
  if (vercelIp) return vercelIp;

  const cfIp = sanitizeIp(req.headers.get("cf-connecting-ip"));
  if (cfIp) return cfIp;

  const realIp = sanitizeIp(req.headers.get("x-real-ip"));
  if (realIp) return realIp;

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    // Use rightmost valid IP appended by the reverse proxy to resist client-injected leftmost spoofing
    const parts = forwarded
      .split(",")
      .map((p) => sanitizeIp(p))
      .filter((p): p is string => Boolean(p));
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return "unknown";
}
