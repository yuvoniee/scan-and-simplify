import type { Language, SummaryFacts } from "./types";

const LANG_INSTRUCTION: Record<Language, string> = {
  en: "Write in simple, plain English (reading level of a 12-year-old).",
  hi: "Write in simple, natural, everyday Hindi in Devanagari script — the way a village health worker speaks. Avoid difficult Sanskrit words and English jargon.",
  kn: "Write in simple, natural, everyday Kannada in Kannada script — the way a village health worker speaks. Avoid difficult words and English jargon.",
};

const SEVERITY_MEANING = `Classification meanings (decided by the clinic's rules, NOT by you):
- red = critical: a clinic-approved critical limit was met; the patient must see a health worker immediately.
- orange = urgent: a clinic-approved urgent limit was met; the patient needs prompt review.
- yellow = outside the range printed on the report; needs review; NOT automatically an emergency.
- green = within the range printed on the report; does NOT guarantee good health.
- grey = could not be confirmed from the report (missing, unreadable, or not comparable).`;

export function buildSummaryPrompt(facts: SummaryFacts, lang: Language): string {
  return `You are helping a nurse at an Indian Primary Health Centre explain a VERIFIED lab report to a patient.
${LANG_INSTRUCTION[lang]}

STRICT RULES:
1. Use ONLY the facts below. Never add tests, values, units, reference ranges or dates.
2. Copy every number EXACTLY as given, using Western digits (0-9). Do not round or convert.
   Write every unit EXACTLY as given, in its original Latin letters (for example "g/dL", "/cumm") — never translate or transliterate units.
3. Keep test names in English (you may add a simple local word in brackets after it).
4. Never change a test's classification. Explain the classification you are given.
5. Do NOT diagnose any disease, do NOT name medicines, doses or treatments, do NOT give diet or treatment plans.
6. Do NOT say a normal result means the patient is healthy. Do NOT say a yellow result is an emergency.
7. Mention EVERY red, orange and yellow test by name in "attention". Do not hide or soften red or orange findings.
8. If something is listed as missing or grey, say it could not be confirmed from the report.
9. Keep each section short: 1–4 simple sentences.

${SEVERITY_MEANING}

FACTS (JSON):
${JSON.stringify(facts, null, 2)}

Return JSON with these string fields, all written in the requested language:
- "overview": address the patient by patient_name (if given), and say what kind of report this is, where it is from and its report_date (copied exactly).
- "findings": the main results in simple words.
- "attention": for EACH red/orange/yellow result give its test name, its exact value and unit, the printed reference range, and what its classification means. If none, say so.
- "normal": briefly mention green results. If none, say so.
- "understanding": neutral, educational points for the patient (no diagnosis, no medicines, no treatment), including that missing or grey items could not be confirmed.`;
}

export const SUMMARY_JSON_SCHEMA = {
  type: "object",
  properties: {
    overview: { type: "string" },
    findings: { type: "string" },
    attention: { type: "string" },
    normal: { type: "string" },
    understanding: { type: "string" },
  },
  required: ["overview", "findings", "attention", "normal", "understanding"],
} as const;
