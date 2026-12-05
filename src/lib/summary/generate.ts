import "server-only";
import { AiError, aiChatDetailed, getAiConfig } from "@/lib/ai/client";
import { buildSummaryPrompt, SUMMARY_JSON_SCHEMA } from "./prompt";
import { checkSummary, hasBlocking, parseSummary } from "./validate";
import { LANGUAGE_NAME, type Language, type SummaryContent, type SummaryFacts, type SummaryWarning } from "./types";

export type GenerateErrorCode =
  | "AI_UNAVAILABLE"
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
  return getAiConfig().summaryModel;
}

/**
 * Generate a summary with Gemini and validate it.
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
  let usedModel = model;
  try {
    ({ text: raw, model: usedModel } = await aiChatDetailed({
      prompt: buildSummaryPrompt(facts, lang),
      jsonSchema: SUMMARY_JSON_SCHEMA,
      model,
      signal,
      temperature: 0.2,
      timeoutMs: Number(process.env.AI_SUMMARY_TIMEOUT_MS) || 120_000,
    }));
  } catch (e) {
    if (e instanceof AiError) {
      const map = {
        unavailable: ["AI_UNAVAILABLE", "The AI service is not reachable right now. Please try again."],
        model_not_found: ["MODEL_NOT_FOUND", `The summary model "${model}" is not available. Check GEMINI_SUMMARY_MODEL.`],
        timeout: ["TIMEOUT", "The AI took too long. Please try again."],
        bad_response: ["INVALID_MODEL_RESPONSE", `The AI did not return a usable ${LANGUAGE_NAME[lang]} summary. Please try again.`],
      } as const;
      const [code, msg] = map[e.kind];
      throw new SummaryGenerationError(code, msg);
    }
    throw e;
  }
  const parsed = parseSummary(raw);
  if (!parsed.ok) {
    throw parsed.reason === "degenerate"
      ? new SummaryGenerationError("POOR_LANGUAGE_OUTPUT", `The AI produced repetitive, unusable ${LANGUAGE_NAME[lang]} text. Nothing was saved. Try again, or use a model with better support for this language.`)
      : new SummaryGenerationError("INVALID_MODEL_RESPONSE", `The AI could not produce a readable ${LANGUAGE_NAME[lang]} summary. Nothing was saved. Please try again.`);
  }
  const warnings = checkSummary(parsed.content, facts, lang);
  if (hasBlocking(warnings)) {
    throw new SummaryGenerationError(
      "FAILED_SAFETY_CHECKS",
      `The ${LANGUAGE_NAME[lang]} summary failed safety checks and was not saved. Please try again.`,
      warnings.filter((w) => w.blocking)
    );
  }
  return { content: parsed.content, warnings, model: usedModel, seconds: Math.round((Date.now() - started) / 1000) };
}
