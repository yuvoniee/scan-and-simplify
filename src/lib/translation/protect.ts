/**
 * Protect medical facts before machine translation.
 * Patient name, lab, report type, test names, values, units, ranges, dates and every other
 * number are replaced by [[n]] placeholders (which MyMemory leaves untouched), then restored.
 * This keeps values and units exact AND keeps identifying details out of the external request.
 */
import { extractNumbers } from "@/lib/summary/facts";
import type { SummaryFacts } from "@/lib/summary/types";

export interface Protected {
  text: string;
  tokens: string[];
}

/** Exact strings from the verified facts that must never be translated. */
export function protectedTerms(f: SummaryFacts): string[] {
  const terms = [
    f.patient_name,
    f.hospital_or_lab,
    f.report_type,
    f.report_date,
    ...f.results.flatMap((r) => [
      r.test_name,
      r.result && r.unit ? `${r.result} ${r.unit}` : null,
      r.reference_range && r.unit ? `${r.reference_range} ${r.unit}` : null,
      r.reference_range,
      r.result,
      r.unit,
    ]),
  ].filter((x): x is string => !!x && x.trim().length > 0);
  return [...new Set(terms)].sort((a, b) => b.length - a.length); // longest first
}

// Any remaining number, range ("12.0 - 15.5") or date ("20/11/2026") not covered above.
const NUMERIC = /\d+(?:[.,/]\d+)*(?:\s*-\s*\d+(?:[.,/]\d+)*)?/g;

const PLACEHOLDER_SPLIT = /(\[\[\d+\]\])/;
const IS_PLACEHOLDER = /^\[\[\d+\]\]$/;
/** Apply fn only to text outside existing placeholders. */
const outside = (s: string, fn: (part: string) => string) =>
  s.split(PLACEHOLDER_SPLIT).map((part) => (IS_PLACEHOLDER.test(part) ? part : fn(part))).join("");

export function protect(text: string, terms: string[]): Protected {
  const tokens: string[] = [];
  const slot = (value: string) => {
    tokens.push(value);
    return `[[${tokens.length}]]`;
  };
  let out = text;
  for (const term of terms) {
    // One placeholder per occurrence, so a dropped occurrence is detected on restore.
    out = outside(out, (part) => part.split(term).reduce((acc, piece, i) => (i === 0 ? piece : acc + slot(term) + piece), ""));
  }
  out = outside(out, (part) => part.replace(NUMERIC, (m) => slot(m)));
  return { text: out, tokens };
}

export class RestoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RestoreError";
  }
}

/** Put the original values back. Throws if any placeholder was lost, duplicated or altered. */
export function restore(translated: string, tokens: string[]): string {
  const seen = new Set<number>();
  const out = translated.replace(/\[\[\s*(\d+)\s*\]\]/g, (_, n: string) => {
    const i = Number(n);
    if (i < 1 || i > tokens.length) throw new RestoreError("Unknown placeholder in translation.");
    seen.add(i);
    return tokens[i - 1];
  });
  if (seen.size !== tokens.length) throw new RestoreError("A protected value was lost in translation.");
  if (/\[\[|\]\]/.test(out)) throw new RestoreError("Malformed placeholder in translation.");
  return out;
}

/** Every number in the English text must appear, unchanged, in the translation. */
export function numbersPreserved(original: string, translated: string): boolean {
  const need = new Map<string, number>();
  for (const n of extractNumbers(original)) need.set(n, (need.get(n) ?? 0) + 1);
  const have = new Map<string, number>();
  for (const n of extractNumbers(translated)) have.set(n, (have.get(n) ?? 0) + 1);
  return [...need].every(([n, c]) => (have.get(n) ?? 0) >= c);
}
