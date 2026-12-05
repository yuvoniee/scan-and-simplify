import "server-only";
import { generateSummary, SummaryGenerationError } from "./generate";
import { buildTemplateSummary, TEMPLATE_MODEL } from "./template";
import { checkSummary } from "./validate";
import type { Language, SummaryContent, SummaryFacts, SummaryWarning } from "./types";

/** Languages enabled for patients. Hindi and Kannada stay off until they pass real-model quality tests. */
export const ENABLED_LANGUAGES: readonly Language[] = ["en"];

export type SummaryMode = "template" | "ai";

export interface ProducedSummary {
  content: SummaryContent;
  warnings: SummaryWarning[];
  model: string;
  source: "template" | "ai";
  /** Set when AI was requested but failed and the template was used instead. */
  fallback: { code: string; message: string } | null;
}

/**
 * English summary that never depends on AI succeeding:
 *  - "template": deterministic text from verified data (instant).
 *  - "ai": local Ollama model; on ANY failure (unavailable, timeout, invalid output,
 *    failed safety checks) the deterministic template is used automatically.
 * Either way the result is an unapproved DRAFT for the nurse.
 */
export async function produceSummary(facts: SummaryFacts, lang: Language, mode: SummaryMode, signal?: AbortSignal): Promise<ProducedSummary> {
  if (!ENABLED_LANGUAGES.includes(lang)) {
    throw new SummaryGenerationError("LANGUAGE_NOT_SUPPORTED", "Only English summaries are available. Hindi and Kannada are disabled until they pass quality testing.");
  }
  const template = (): ProducedSummary => {
    const content = buildTemplateSummary(facts);
    return { content, warnings: checkSummary(content, facts, lang), model: TEMPLATE_MODEL, source: "template", fallback: null };
  };
  if (mode === "template") return template();
  try {
    const r = await generateSummary(facts, lang, signal);
    return { content: r.content, warnings: r.warnings, model: r.model, source: "ai", fallback: null };
  } catch (e) {
    if (signal?.aborted) throw e;
    const err = e instanceof SummaryGenerationError ? e : new SummaryGenerationError("INVALID_MODEL_RESPONSE", "The local AI failed.");
    return { ...template(), fallback: { code: err.code, message: err.message } };
  }
}
