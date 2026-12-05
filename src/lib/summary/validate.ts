/**
 * Deterministic safety checks on AI-generated (or nurse-edited) summary text.
 * BLOCKING issues make a summary invalid: it is not saved after generation and
 * cannot be approved until edited. ADVISORY issues are heuristic wording checks
 * that the nurse must explicitly acknowledge. The nurse remains responsible for review.
 */
import { allowedNumbers, extractNumbers } from "./facts";
import {
  BLOCKING_CODES,
  SECTION_KEYS,
  summaryContentSchema,
  type Language,
  type SummaryContent,
  type SummaryFacts,
  type SummaryWarning,
  type WarningCode,
} from "./types";

const MEDICATION = [
  /\b(tablets?|capsules?|syrups?|injections?|dose|dosage|prescri\w*|medicines?|medications?|antibiotics?|supplements?|iron pills?|paracetamol|metformin|insulin|treat(ment|ed|ing)?)\b/i,
  /(दवा|दवाई|दवाइयाँ|गोली|गोलियाँ|खुराक|इंजेक्शन|सिरप|इलाज)/,
  /(ಔಷಧ|ಮಾತ್ರೆ|ಡೋಸ್|ಚುಚ್ಚುಮದ್ದು|ಸಿರಪ್|ಚಿಕಿತ್ಸೆ)/,
];
const DIAGNOSIS = [
  /\b(you have|you are suffering|diagnos\w*|anaemi[ac]|anemi[ac]|diabet\w*|infection|disease|cancer|leukemia|hypertension)\b/i,
  /(आपको .{0,20}(है|हो गया)|निदान|बीमारी|रोग है|मधुमेह|डायबिटीज|एनीमिया|संक्रमण)/,
  /(ನಿಮಗೆ .{0,20}(ಇದೆ|ಆಗಿದೆ)|ರೋಗನಿರ್ಣಯ|ಕಾಯಿಲೆ|ರೋಗ ಇದೆ|ಮಧುಮೇಹ|ರಕ್ತಹೀನತೆ|ಸೋಂಕು)/,
];
// Negated forms are the safe warning we WANT ("this does not mean you are healthy"), so they are
// skipped: English and Hindi put the negation before the phrase, Kannada after it.
const REASSURANCE = [
  /(?<!\b(?:not|never|doesn't|does not)\b[^.]{0,40})\b(you are (healthy|fine|perfectly)|nothing to worry|no need to worry|completely normal health)\b/i,
  /((?<!नहीं[^।.]{0,40})आप पूरी तरह स्वस्थ|चिंता की कोई बात नहीं)/,
  /(ನೀವು ಸಂಪೂರ್ಣ(?:ವಾಗಿ)? ಆರೋಗ್ಯವಾಗಿದ್ದೀರಿ(?!\s*ಎಂದು)|ಚಿಂತೆ ಮಾಡುವ ಅಗತ್ಯವಿಲ್ಲ)/,
];

/** Allowed small counting numbers ("2 results", "1 test"). */
const SMALL = new Set(Array.from({ length: 11 }, (_, i) => String(i)));

const SCRIPT: Record<Exclude<Language, "en">, { re: RegExp; name: string }> = {
  hi: { re: /[ऀ-ॿ]/g, name: "Devanagari (Hindi)" },
  kn: { re: /[ಀ-೿]/g, name: "Kannada" },
};
/** Letters from scripts that should never appear (e.g. Chinese/Thai/Telugu leakage from small models). */
const FOREIGN_SCRIPTS = /[ఀ-౿஀-௿ഀ-ൿঀ-৿฀-๿぀-ヿ一-鿿가-힯؀-ۿ]/g;

const MESSAGE: Record<WarningCode, string> = {
  UNKNOWN_NUMBER: "Contains a number that is not on the report",
  MISSING_FINDING: "A result that needs attention is not mentioned",
  MISSING_VALUE: "The reported value of a result that needs attention is missing or altered",
  MISSING_UNIT: "The unit of a result that needs attention is missing or altered",
  EMPTY_SECTION: "Section is empty",
  WRONG_SCRIPT: "Text is not in the selected language's script",
  MEDICATION_OR_TREATMENT: "Mentions medicine or treatment",
  DIAGNOSIS_LANGUAGE: "May name or imply a diagnosis",
  REASSURANCE: "May falsely reassure the patient",
};

function warn(code: WarningCode, detail: string): SummaryWarning {
  return { code, message: MESSAGE[code], detail, blocking: BLOCKING_CODES.has(code) };
}

/** Share of letters in the target script (ignores digits, punctuation, Latin test names/units). */
export function scriptRatio(text: string, lang: Exclude<Language, "en">): number {
  const target = (text.match(SCRIPT[lang].re) ?? []).length;
  const otherIndic = (text.match(FOREIGN_SCRIPTS) ?? []).length + (lang === "hi" ? (text.match(SCRIPT.kn.re) ?? []).length : (text.match(SCRIPT.hi.re) ?? []).length);
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const total = target + otherIndic + latin;
  return total === 0 ? 0 : target / total;
}

export function checkSummary(content: SummaryContent, facts: SummaryFacts, lang: Language = "en"): SummaryWarning[] {
  const warnings: SummaryWarning[] = [];
  const all = SECTION_KEYS.map((k) => content[k]).join("\n");

  // Numbers must come from the report.
  const allowed = allowedNumbers(facts);
  for (const n of new Set(extractNumbers(all))) {
    if (!allowed.has(n) && !SMALL.has(n)) warnings.push(warn("UNKNOWN_NUMBER", n));
  }

  // Every red/orange/yellow result: named, with its exact value and unit.
  const lowered = all.toLowerCase();
  const numbersInText = new Set(extractNumbers(all));
  for (const r of facts.results) {
    if (r.severity !== "red" && r.severity !== "orange" && r.severity !== "yellow") continue;
    if (!lowered.includes(r.test_name.toLowerCase())) {
      warnings.push(warn("MISSING_FINDING", r.test_name));
      continue;
    }
    const value = r.result ? extractNumbers(r.result)[0] : undefined;
    if (value && !numbersInText.has(value)) warnings.push(warn("MISSING_VALUE", `${r.test_name}: ${r.result}`));
    if (r.unit && !lowered.includes(r.unit.toLowerCase())) warnings.push(warn("MISSING_UNIT", `${r.test_name}: ${r.unit}`));
  }

  for (const k of SECTION_KEYS) if (!content[k].trim()) warnings.push(warn("EMPTY_SECTION", k));

  // Language / script check (malformed language).
  // Names copied from the report (lab, report type, patient, tests, units) are not the model's words:
  // exclude them from the script and wording checks (e.g. "Diagnostic Lab" is not a diagnosis).
  const keep = [...facts.results.flatMap((r) => [r.test_name, r.unit]), facts.report_type, facts.hospital_or_lab, facts.patient_name]
    .filter((x): x is string => !!x)
    .sort((a, b) => b.length - a.length);
  const stripNames = (text: string) => keep.reduce((t, name) => t.split(name).join(" "), text);

  if (lang !== "en") {
    for (const k of SECTION_KEYS) {
      const text = stripNames(content[k]);
      if (content[k].trim() && scriptRatio(text, lang) < 0.6) warnings.push(warn("WRONG_SCRIPT", `${k}: expected mostly ${SCRIPT[lang].name}`));
    }
  }
  const foreign = all.match(FOREIGN_SCRIPTS);
  if (foreign) warnings.push(warn("WRONG_SCRIPT", `unexpected characters: ${[...new Set(foreign)].slice(0, 6).join("")}`));

  // Advisory wording heuristics.
  const wording = stripNames(all);
  const scan = (patterns: RegExp[], code: WarningCode) => {
    for (const re of patterns) {
      const m = wording.match(re);
      if (m) warnings.push(warn(code, m[0]));
    }
  };
  scan(MEDICATION, "MEDICATION_OR_TREATMENT");
  scan(DIAGNOSIS, "DIAGNOSIS_LANGUAGE");
  scan(REASSURANCE, "REASSURANCE");
  return warnings;
}

export const hasBlocking = (w: SummaryWarning[]) => w.some((x) => x.blocking);

/**
 * Detect degenerate model output (e.g. a word repeated hundreds of times),
 * which small models produce for low-resource languages.
 */
export function isDegenerate(text: string): boolean {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length < 12) return false;
  let run = 1;
  for (let i = 1; i < tokens.length; i++) {
    run = tokens[i] === tokens[i - 1] ? run + 1 : 1;
    if (run >= 6) return true;
  }
  const counts = new Map<string, number>();
  for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1);
  const top = Math.max(...counts.values());
  return tokens.length >= 40 && top / tokens.length > 0.3;
}

/** Parse the model's JSON. Never throws. */
export function parseSummary(raw: string): { ok: true; content: SummaryContent } | { ok: false; reason: "not_json" | "wrong_shape" | "degenerate" } {
  let json: unknown;
  try {
    json = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  } catch {
    return { ok: false, reason: isDegenerate(raw) ? "degenerate" : "not_json" };
  }
  const parsed = summaryContentSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "wrong_shape" };
  if (SECTION_KEYS.some((k) => isDegenerate(parsed.data[k]))) return { ok: false, reason: "degenerate" };
  return { ok: true, content: parsed.data };
}
