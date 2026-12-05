import "server-only";

/**
 * Minimal server-side client for a local Ollama instance.
 * Config comes from server-only env vars; never import this from client components.
 * Docs: https://github.com/ollama/ollama/blob/main/docs/api.md#generate-a-chat-completion
 */

export function getOllamaConfig() {
  return {
    baseUrl: (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, ""),
    model: process.env.OLLAMA_MODEL || "qwen3-vl:4b",
    /** Text model for patient summaries; defaults to the extraction model. */
    summaryModel: process.env.OLLAMA_SUMMARY_MODEL || process.env.OLLAMA_MODEL || "qwen3-vl:4b",
    timeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS) || 180_000,
  };
}

export type OllamaErrorKind = "unavailable" | "model_not_found" | "timeout" | "bad_response";

export class OllamaError extends Error {
  constructor(public kind: OllamaErrorKind, message: string) {
    super(message);
    this.name = "OllamaError";
  }
}

interface ChatOptions {
  prompt: string;
  /** Base64-encoded images (no data: prefix). */
  images?: string[];
  /** JSON schema or "json" to constrain output. */
  format?: object | "json";
  signal?: AbortSignal;
  /** Override the configured model (e.g. the summary model). */
  model?: string;
  /** Extra Ollama options (num_predict, repeat_penalty, temperature…). */
  options?: Record<string, number>;
  /** Override the configured timeout for this call. */
  timeoutMs?: number;
}

export async function ollamaChat({ prompt, images, format, signal, model: modelOverride, options, timeoutMs: timeoutOverride }: ChatOptions): Promise<string> {
  const { baseUrl, model: defaultModel, timeoutMs: defaultTimeout } = getOllamaConfig();
  const timeoutMs = timeoutOverride ?? defaultTimeout;
  const model = modelOverride ?? defaultModel;
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: combined,
      body: JSON.stringify({
        model,
        stream: false,
        think: false, // qwen3 "thinking" models: we only want the final JSON
        format,
        options: { temperature: 0, ...options },
        messages: [{ role: "user", content: prompt, ...(images?.length ? { images } : {}) }],
      }),
    });
  } catch (err) {
    if (timeout.aborted) throw new OllamaError("timeout", `No response from the local model within ${Math.round(timeoutMs / 1000)}s.`);
    if (signal?.aborted) throw err;
    throw new OllamaError("unavailable", "Could not connect to Ollama.");
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 404 || /not found/i.test(body)) {
      throw new OllamaError("model_not_found", `Model "${model}" is not installed in Ollama.`);
    }
    throw new OllamaError("bad_response", `Ollama returned HTTP ${res.status}.`);
  }

  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    throw new OllamaError("bad_response", "Ollama returned a non-JSON response.");
  }
  const content = (payload as { message?: { content?: unknown } })?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    // Diagnostics only — never log content.
    const p = payload as { done_reason?: string; eval_count?: number; message?: { thinking?: string } };
    console.warn(`[ollama] empty answer from ${model}: done_reason=${p.done_reason} eval_count=${p.eval_count} thinking_chars=${p.message?.thinking?.length ?? 0}`);
    throw new OllamaError("bad_response", "Ollama returned an empty message.");
  }
  return content;
}

/** Lightweight health check used by GET /api/extract-report. */
export async function ollamaStatus(): Promise<{ reachable: boolean; modelInstalled: boolean; model: string }> {
  const { baseUrl, model } = getOllamaConfig();
  try {
    const res = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    if (!res.ok) return { reachable: false, modelInstalled: false, model };
    const data = (await res.json()) as { models?: { name?: string; model?: string }[] };
    const names = (data.models ?? []).flatMap((m) => [m.name, m.model]);
    return { reachable: true, modelInstalled: names.includes(model), model };
  } catch {
    return { reachable: false, modelInstalled: false, model };
  }
}
