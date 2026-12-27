import { getEnvClean } from "@/lib/security/env";
import { logEvent } from "@/lib/security/logger";

export interface GeminiMessage {
  role: "user" | "model";
  parts: { text: string }[];
}

export interface GeminiResponse {
  ok: boolean;
  text?: string;
  modelUsed?: string;
  errorCode?: "MISSING_KEY" | "INVALID_KEY" | "QUOTA_EXCEEDED" | "TIMEOUT" | "UPSTREAM_ERROR";
}

const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];

export async function callGemini(params: {
  systemInstruction: string;
  history: GeminiMessage[];
  userMessage: string;
  requestId?: string;
}): Promise<GeminiResponse> {
  const apiKey = getEnvClean("GEMINI_API_KEY");
  if (!apiKey) {
    logEvent("error", "gemini_missing_key", { requestId: params.requestId });
    return { ok: false, errorCode: "MISSING_KEY" };
  }

  const preferredModel = getEnvClean("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  const modelsToTry = [preferredModel, ...FALLBACK_MODELS.filter((m) => m !== preferredModel)];

  const contents: GeminiMessage[] = [
    ...params.history,
    { role: "user", parts: [{ text: params.userMessage }] },
  ];

  let sawTimeout = false;

  for (const model of modelsToTry) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemInstruction }] },
          contents,
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 1200,
            responseMimeType: "application/json",
          },
        }),
      });

      clearTimeout(timeout);

      if (res.status === 401 || res.status === 403) {
        logEvent("error", "gemini_invalid_key", { requestId: params.requestId, model, status: res.status });
        return { ok: false, errorCode: "INVALID_KEY" };
      }

      if (res.status === 429) {
        logEvent("warn", "gemini_quota_exceeded", { requestId: params.requestId, model });
        return { ok: false, errorCode: "QUOTA_EXCEEDED" };
      }

      if (res.status === 404) {
        logEvent("warn", "gemini_model_not_found_retrying", { requestId: params.requestId, model });
        continue;
      }

      if (!res.ok) {
        logEvent("error", "gemini_upstream_error", { requestId: params.requestId, model, status: res.status });
        continue;
      }

      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text === "string" && text.trim()) {
        return { ok: true, text: text.trim(), modelUsed: model };
      }
    } catch (err) {
      clearTimeout(timeout);
      const isAbort = err instanceof Error && err.name === "AbortError";
      if (isAbort) sawTimeout = true;
      logEvent("error", isAbort ? "gemini_timeout" : "gemini_network_error", {
        requestId: params.requestId,
        model,
      });
      // Continue trying fallback models instead of failing immediately on single-model timeout
      continue;
    }
  }

  return { ok: false, errorCode: sawTimeout ? "TIMEOUT" : "UPSTREAM_ERROR" };
}
