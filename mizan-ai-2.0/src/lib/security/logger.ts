import { randomUUID } from "crypto";

const SENSITIVE_KEYS =
  /password|secret|token|key|authorization|cookie|database_url|health_?condition|medical_?condition|diagnosis|allerg(y|ies)|medication|insulin|health_?data/i;

export function redactObject(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === "string") {
    return obj
      .replace(/AIza[0-9A-Za-z\-_]{35}/g, "[REDACTED_GEMINI_KEY]")
      .replace(/postgresql:\/\/[^\s]+/gi, "[REDACTED_DB_URL]");
  }
  if (Array.isArray(obj)) return obj.map(redactObject);
  if (typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEYS.test(k) ? "[REDACTED]" : redactObject(v);
    }
    return out;
  }
  return obj;
}

export function logEvent(
  level: "info" | "warn" | "error",
  event: string,
  meta: Record<string, unknown> = {}
) {
  const payload = {
    ts: new Date().toISOString(),
    requestId: meta.requestId || randomUUID(),
    level,
    event,
    ...(redactObject(meta) as Record<string, unknown>),
  };
  if (level === "error") console.error(JSON.stringify(payload));
  else if (level === "warn") console.warn(JSON.stringify(payload));
  else console.log(JSON.stringify(payload));
}
