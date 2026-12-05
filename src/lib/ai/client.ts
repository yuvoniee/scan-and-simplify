import "server-only";
import { ApiError, GoogleGenAI } from "@google/genai";

/**
 * Server-side Gemini client for report extraction and patient summaries.
 * The API key is server-only; never import this from client components.
 * NOTE: on Gemini's free tier Google may use submitted content to improve its models —
 * synthetic test data only until billing (paid tier) is enabled.
 */

export function getAiConfig() {
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  return {
    model,
    summaryModel: process.env.GEMINI_SUMMARY_MODEL || model,
    /**
     * Tried in order when the chosen model's quota is used up (free tier: about 20 requests
     * per model per day, counted separately for each model). Set GEMINI_FALLBACK_MODELS=""
     * to turn fallback off.
     */
    fallbackModels: (process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.5-flash-lite,gemini-3.6-flash")
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean),
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 120_000,
  };
}

export type AiErrorKind = "unavailable" | "model_not_found" | "timeout" | "bad_response";

export class AiError extends Error {
  constructor(public kind: AiErrorKind, message: string) {
    super(message);
    this.name = "AiError";
  }
}

export interface ChatOptions {
  prompt: string;
  /** Base64-encoded images (no data: prefix). */
  images?: { data: string; mimeType: string }[];
  /** JSON schema the answer must follow. */
  jsonSchema?: object;
  signal?: AbortSignal;
  /** Override the configured model (e.g. the summary model). */
  model?: string;
  temperature?: number;
  timeoutMs?: number;
}

let cached: { key: string; client: GoogleGenAI } | null = null;
function ai() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new AiError("unavailable", "GEMINI_API_KEY is not set.");
  // GEMINI_BASE_URL is only for tests (a fake server speaking the Gemini REST format).
  const baseUrl = process.env.GEMINI_BASE_URL;
  const key = apiKey + "|" + (baseUrl ?? "");
  if (cached?.key !== key) cached = { key, client: new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) }) };
  return cached.client;
}

/** Models whose quota ran out, and when to try them again (kept per server process). */
const exhaustedUntil = new Map<string, number>();
const MAX_SKIP_MS = 24 * 3600_000;

/** Seconds until the quota resets, from Gemini's 429 details ("retryDelay":"79135s"). */
function retryDelayMs(err: ApiError): number | null {
  const m = /"retryDelay"s*:s*"(d+(?:.d+)?)s"/.exec(err.message);
  return m ? Math.min(Number(m[1]) * 1000, MAX_SKIP_MS) : null;
}

/** A 429 for a per-day quota won't clear by waiting a few seconds: move to the next model. */
const isDailyQuota = (err: unknown) => err instanceof ApiError && err.status === 429 && /PerDay/i.test(err.message);

/** Same as aiChat, but also says which model answered (it may be a fallback model). */
export async function aiChatDetailed({ prompt, images, jsonSchema, signal, model: modelOverride, temperature = 0, timeoutMs }: ChatOptions): Promise<{ text: string; model: string }> {
  const cfg = getAiConfig();
  const primary = modelOverride ?? cfg.model;
  const chain = [primary, ...cfg.fallbackModels.filter((m) => m !== primary)];
  const now = Date.now();
  const candidates = chain.filter((m) => (exhaustedUntil.get(m) ?? 0) <= now);
  if (!candidates.length) throw new AiError("unavailable", "The AI usage limit for today has been reached. Please try again later.");

  const ms = timeoutMs ?? cfg.timeoutMs;
  const timeout = AbortSignal.timeout(ms);
  const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let lastErr: unknown;
  for (const model of candidates) {
    const request = () =>
      ai().models.generateContent({
        model,
        contents: [{ role: "user", parts: [...(images ?? []).map((i) => ({ inlineData: i })), { text: prompt }] }],
        config: {
          temperature,
          abortSignal,
          ...(jsonSchema ? { responseMimeType: "application/json", responseJsonSchema: jsonSchema } : {}),
        },
      });
    try {
      const text = (await withRetry(request, abortSignal)).text;
      if (typeof text !== "string" || !text.trim()) throw new AiError("bad_response", "The AI returned an empty answer.");
      if (model !== primary) console.warn(`[ai] answered by fallback model ${model}`);
      return { text, model };
    } catch (err) {
      lastErr = err;
      if (abortSignal.aborted) break;
      if (err instanceof ApiError && err.status === 429) {
        // Quota used up for this model: remember it and try the next one.
        exhaustedUntil.set(model, Date.now() + (retryDelayMs(err) ?? 60_000));
        console.warn(`[ai] ${model} quota reached (${isDailyQuota(err) ? "daily" : "per-minute"}); trying next model`);
        continue;
      }
      break; // any other error: report it, don't hide it behind another model
    }
  }

  const err = lastErr;
  if (timeout.aborted) throw new AiError("timeout", `No response from the AI within ${Math.round(ms / 1000)}s.`);
  if (signal?.aborted) throw err;
  if (err instanceof AiError) throw err;
  if (err instanceof ApiError) {
    if (err.status === 404) throw new AiError("model_not_found", `Model "${primary}" is not available.`);
    if (err.status === 400) throw new AiError("bad_response", "The AI rejected the request (HTTP 400).");
    if (err.status === 429) throw new AiError("unavailable", "The AI usage limit has been reached. Please try again later.");
    throw new AiError("unavailable", `The AI service returned HTTP ${err.status}.`);
  }
  throw new AiError("unavailable", "Could not reach the AI service.");
}

export async function aiChat(options: ChatOptions): Promise<string> {
  return (await aiChatDetailed(options)).text;
}

/** For tests: forget which models ran out of quota. */
export function resetAiQuotaMemory() {
  exhaustedUntil.clear();
}

/**
 * Gemini answers 429 (per-minute limit) and 503 (high demand) for short bursts, especially on
 * the free tier. Retry those a few times with a growing pause; anything else fails at once.
 * A per-DAY quota is not retried here (waiting seconds won't help): the caller moves on.
 */
const RETRY_DELAYS_MS = [1500, 4000, 8000];

async function withRetry<T>(fn: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const retryable = err instanceof ApiError && [429, 500, 503].includes(err.status) && !isDailyQuota(err);
      const delay = RETRY_DELAYS_MS[attempt];
      if (!retryable || delay === undefined || signal.aborted) throw err;
      console.warn(`[ai] HTTP ${(err as ApiError).status}, retrying in ${delay / 1000}s`);
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, delay);
        signal.addEventListener("abort", () => (clearTimeout(t), reject(err)), { once: true });
      });
    }
  }
}

/** Lightweight health check used by GET /api/extract-report (does not call the model). */
export async function aiStatus(): Promise<{ reachable: boolean; modelInstalled: boolean; model: string }> {
  const { model } = getAiConfig();
  const configured = Boolean(process.env.GEMINI_API_KEY);
  return { reachable: configured, modelInstalled: configured, model };
}
