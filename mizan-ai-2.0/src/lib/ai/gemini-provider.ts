import { getEnvClean } from "@/lib/security/env";
import { logEvent } from "@/lib/security/logger";

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface GeminiMessage {
  role: "user" | "model";
  parts: { text: string }[];
}

export interface GeminiImageAttachment {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64Data: string;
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
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
];

const TOTAL_GEMINI_BUDGET_MS = 20_000;
const PER_MODEL_TIMEOUT_MS = 9_000;

function sleepWithJitter(attemptIndex: number, remainingBudgetMs: number): Promise<void> {
  const baseMs = Math.min(900, 160 * Math.pow(2, attemptIndex));
  const jitterMs = Math.floor(Math.random() * 140);
  const waitMs = Math.min(baseMs + jitterMs, Math.max(0, remainingBudgetMs - 1600));
  if (waitMs <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, waitMs));
}

export async function callGemini(params: {
  systemInstruction: string;
  history: GeminiMessage[];
  userMessage: string;
  imageAttachment?: GeminiImageAttachment | null;
  requestId?: string;
}): Promise<GeminiResponse> {
  const apiKey = getEnvClean("GEMINI_API_KEY");
  if (!apiKey) {
    logEvent("error", "gemini_missing_key", { requestId: params.requestId });
    return { ok: false, errorCode: "MISSING_KEY" };
  }

  const preferredModel = getEnvClean("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  const modelsToTry = [preferredModel, ...FALLBACK_MODELS.filter((m) => m !== preferredModel)];

  const userParts: GeminiPart[] = [{ text: params.userMessage }];
  if (params.imageAttachment?.base64Data && params.imageAttachment?.mimeType) {
    userParts.push({
      inlineData: {
        mimeType: params.imageAttachment.mimeType,
        data: params.imageAttachment.base64Data,
      },
    });
  }

  const contents: Array<{ role: "user" | "model"; parts: GeminiPart[] }> = [
    ...params.history,
    { role: "user", parts: userParts },
  ];

  let sawTimeout = false;
  const deadline = Date.now() + TOTAL_GEMINI_BUDGET_MS;

  for (let idx = 0; idx < modelsToTry.length; idx++) {
    const model = modelsToTry[idx];
    const remainingBudget = deadline - Date.now();
    if (remainingBudget < 1500) {
      sawTimeout = true;
      break;
    }
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Math.min(PER_MODEL_TIMEOUT_MS, remainingBudget)
    );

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
            temperature: 0.4,
            maxOutputTokens: 2200,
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
        await sleepWithJitter(idx, deadline - Date.now());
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
      await sleepWithJitter(idx, deadline - Date.now());
      continue;
    }
  }

  return { ok: false, errorCode: sawTimeout ? "TIMEOUT" : "UPSTREAM_ERROR" };
}
