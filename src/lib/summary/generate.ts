import "server-only";
import { getOllamaConfig, ollamaChat, OllamaError } from "@/lib/ollama/client";
import { buildSummaryPrompt, SUMMARY_JSON_SCHEMA } from "./prompt";
import { checkSummary, hasBlocking, parseSummary } from "./validate";
import { LANGUAGE_NAME, type Language, type SummaryContent, type SummaryFacts, type SummaryWarning } from "./types";

export type GenerateErrorCode =
  | "OLLAMA_UNAVAILABLE"
  | "MODEL_NOT_FOUND"
  | "TIMEOUT"
  | "INVALID_MODEL_RESPONSE"
  | "POOR_LANGUAGE_OUTPUT"
  | "FAILED_SAFETY_CHECKS"
  | "LANGUAGE_NOT_SUPPORTED";

export class SummaryGenerationError extends Error {
  constructor(
    public code: GenerateErrorCode,
    message: string,
    public issues: SummaryWarning[] = []
  ) {
    super(message);
    this.name = "SummaryGenerationError";
  }
}

export function summaryModel() {
  return getOllamaConfig().summaryModel;
}

/**
 * Generate a summary locally via Ollama (nothing leaves this computer) and validate it.
 * Throws if the output is unusable or fails any BLOCKING check — such output is never saved.
 * Returns advisory warnings for the nurse to acknowledge.
 */
export async function generateSummary(
  facts: SummaryFacts,
  lang: Language,
  signal?: AbortSignal
): Promise<{ content: SummaryContent; warnings: SummaryWarning[]; model: string; seconds: number }> {
  const model = summaryModel();
  const started = Date.now();
  let raw: string;
  try {
    raw = await ollamaChat({
      prompt: buildSummaryPrompt(facts, lang),
      format: SUMMARY_JSON_SCHEMA,
      model,
      signal,
      // Large context: "thinking" builds (like the installed qwen3-vl:4b) reason for thousands of
      // tokens before answering. Repetition penalty curbs loops in low-resource languages.
      options: {
        temperature: 0.2,
        repeat_penalty: 1.3,
        num_ctx: Number(process.env.OLLAMA_SUMMARY_NUM_CTX) || 16384,
        num_predict: 12000,
      },
      timeoutMs: Number(process.env.OLLAMA_SUMMARY_TIMEOUT_MS) || 600_000,
    });
  } catch (e) {
    if (e instanceof OllamaError) {
      const map = {
        unavailable: ["OLLAMA_UNAVAILABLE", "The local AI service (Ollama) is not running. Start Ollama and try again."],
        model_not_found: ["MODEL_NOT_FOUND", `The summary model "${model}" is not installed in Ollama.`],
        timeout: ["TIMEOUT", "The local AI took too long. Please try again."],
        bad_response: ["INVALID_MODEL_RESPONSE", `The local AI did not return a usable ${LANGUAGE_NAME[lang]} summary. Please try again.`],
      } as const;
      const [code, msg] = map[e.kind];
      throw new SummaryGenerationError(code, msg);
    }
    throw e;
  }
  const parsed = parseSummary(raw);
  if (!parsed.ok) {
    throw parsed.reason === "degenerate"
      ? new SummaryGenerationError("POOR_LANGUAGE_OUTPUT", `The local AI produced repetitive, unusable ${LANGUAGE_NAME[lang]} text. Nothing was saved. Try again, or use a model with better support for this language.`)
      : new SummaryGenerationError("INVALID_MODEL_RESPONSE", `The local AI could not produce a readable ${LANGUAGE_NAME[lang]} summary. Nothing was saved. Please try again.`);
  }
  const warnings = checkSummary(parsed.content, facts, lang);
  if (hasBlocking(warnings)) {
    throw new SummaryGenerationError(
      "FAILED_SAFETY_CHECKS",
      `The ${LANGUAGE_NAME[lang]} summary failed safety checks and was not saved. Please try again.`,
      warnings.filter((w) => w.blocking)
    );
  }
  return { content: parsed.content, warnings, model, seconds: Math.round((Date.now() - started) / 1000) };
}
