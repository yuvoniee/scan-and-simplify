import "server-only";
import { generateSummary, SummaryGenerationError } from "./generate";
import { buildTemplateSummary, TEMPLATE_MODEL } from "./template";
import { checkSummary } from "./validate";
import type { Language, SummaryContent, SummaryFacts, SummaryWarning } from "./types";

/** Languages enabled for patients. Hindi and Kannada passed real-model tests (gemini-3.8-flash); they are AI-only. */
export const ENABLED_LANGUAGES: readonly Language[] = ["en", "hi", "kn"];
/** The deterministic template is written in English, so it is never used for other languages. */
export const TEMPLATE_LANGUAGES: readonly Language[] = ["en"];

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
 *  - "ai": Gemini model; on ANY failure (unavailable, timeout, invalid output,
 *    failed safety checks) the deterministic template is used automatically.
 * Either way the result is an unapproved DRAFT for the nurse.
 */
export async function produceSummary(facts: SummaryFacts, lang: Language, mode: SummaryMode, signal?: AbortSignal): Promise<ProducedSummary> {
  if (!ENABLED_LANGUAGES.includes(lang)) {
    throw new SummaryGenerationError("LANGUAGE_NOT_SUPPORTED", "This language is not available.");
  }
  const hasTemplate = TEMPLATE_LANGUAGES.includes(lang);
  if (mode === "template" && !hasTemplate) {
    throw new SummaryGenerationError("LANGUAGE_NOT_SUPPORTED", 'Hindi and Kannada summaries are written by AI only. Use "Generate with AI".');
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
    // Never give a Hindi/Kannada patient English text silently: report the failure instead.
    if (!hasTemplate) throw e;
    const err = e instanceof SummaryGenerationError ? e : new SummaryGenerationError("INVALID_MODEL_RESPONSE", "The AI failed.");
    return { ...template(), fallback: { code: err.code, message: err.message } };
  }
}
