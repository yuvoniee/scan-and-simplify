import "server-only";
import { SECTION_KEYS, type SummaryContent, type SummaryFacts } from "@/lib/summary/types";
import { translateProtected, TranslationError, type TargetLang } from "./mymemory";
import { numbersPreserved, protect, protectedTerms, restore, RestoreError } from "./protect";

/**
 * Machine-translate an English summary's five text sections.
 * Values, units, ranges, dates, test names, lab and patient name are protected and verified.
 * The result is NOT saved and NOT medically verified — a nurse must review it before sharing.
 */
export async function translateSummary(content: SummaryContent, facts: SummaryFacts, target: TargetLang): Promise<SummaryContent> {
  const terms = protectedTerms(facts);
  const out = {} as SummaryContent;
  for (const k of SECTION_KEYS) {
    const { text, tokens } = protect(content[k], terms);
    let restored: string;
    try {
      restored = restore(await translateProtected(text, target), tokens);
    } catch (e) {
      if (e instanceof RestoreError) throw new TranslationError("VALUES_ALTERED", "The translation changed or dropped a medical value, so it was discarded.");
      throw e;
    }
    if (!numbersPreserved(content[k], restored)) {
      throw new TranslationError("VALUES_ALTERED", "The translation changed or dropped a medical value, so it was discarded.");
    }
    out[k] = restored;
  }
  return out;
}
