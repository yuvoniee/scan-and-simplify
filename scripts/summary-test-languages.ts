/**
 * Real-model language test for patient summaries (SYNTHETIC report only).
 *   npm run summary:test-languages              (en, hi, kn)
 *   npm run summary:test-languages -- kn        (one language)
 *   npm run summary:test-languages -- en 2      (2 attempts)
 *
 * A language PASSES for the configured GEMINI_SUMMARY_MODEL only if EVERY attempt:
 *  - returns valid JSON (no repetition loop, correct script),
 *  - has no blocking issues (all numbers from the report; every attention result named with
 *    its exact value and unit; no empty sections),
 *  - has no advisory issues (no medicine/treatment, diagnosis or false-reassurance wording).
 * Results are printed only. Languages are enabled in src/lib/summary/produce.ts (ENABLED_LANGUAGES).
 * Translation quality still needs a native speaker's review.
 */
import { classifyReport } from "../src/lib/clinical/engine";
import { buildFacts } from "../src/lib/summary/facts";
import { generateSummary, summaryModel } from "../src/lib/summary/generate";
import { LANGUAGES, type Language } from "../src/lib/summary/types";
import type { VerifiedReport } from "../src/lib/patients/types";

const tests: VerifiedReport["tests"] = [
  { test_name: "Haemoglobin", result: "10.4", unit: "g/dL", reference_range: "12.0 - 15.5", source_text: null, confidence: "clear" },
  { test_name: "Total WBC Count", result: "7800", unit: "/cumm", reference_range: "4000 - 11000", source_text: null, confidence: "clear" },
  { test_name: "MCV", result: "82", unit: "fL", reference_range: null, source_text: null, confidence: "clear" },
];
const report = {
  report_id: "R-SYNTHETC", patient_id: "P-SYNTHETC", status: "verified", report_date_printed: "20/11/2026", report_date: "2026-11-20",
  uploaded_at: new Date().toISOString(), verified_at: new Date().toISOString(), verified_by: "Synthetic", document_type: "Complete Blood Count",
  hospital_or_lab: "Synthetic Diagnostic Lab", doctor_name: null, printed_patient: { name: null, age: null, gender: null, phone: null },
  tests, extraction_notes: [], file: null, submission_id: "x", classification: null, classification_id: null, reviews: [],
} satisfies VerifiedReport;

async function main() {
  const model = summaryModel();
  const facts = buildFacts(report, classifyReport(tests, { age_years: 34, sex: "female" }, [], { reportVerified: true }), "Test Patient Alpha");
  const langArg = process.argv[2] as Language | undefined;
  const attempts = Number(process.argv[3]) || 1;
  const langs = langArg && (LANGUAGES as readonly string[]).includes(langArg) ? [langArg] : LANGUAGES;
  console.log(`Summary model: ${model}  ·  attempts per language: ${attempts}`);

  for (const lang of langs) {
    const issues: string[] = [];
    const times: number[] = [];
    for (let i = 1; i <= attempts; i++) {
      const t = Date.now();
      try {
        const r = await generateSummary(facts, lang);
        times.push((Date.now() - t) / 1000);
        console.log(`\n===== ${lang} attempt ${i}: generated in ${times.at(-1)!.toFixed(0)}s =====`);
        for (const [k, v] of Object.entries(r.content)) console.log(`[${k}] ${v}`);
        if (r.warnings.length) {
          issues.push(...r.warnings.map((w) => `attempt ${i}: ${w.code} ${w.detail}`));
          console.log(`ADVISORY ISSUES: ${r.warnings.map((w) => `${w.code}:${w.detail}`).join(", ")}`);
        } else console.log("CHECKS: all passed");
      } catch (e) {
        times.push((Date.now() - t) / 1000);
        const err = e as { code?: string; message?: string; issues?: { code: string; detail: string }[] };
        issues.push(`attempt ${i}: ${err.code ?? "ERROR"}${err.issues?.length ? " — " + err.issues.map((x) => `${x.code}:${x.detail}`).join(", ") : ""}`);
        console.log(`\n===== ${lang} attempt ${i}: FAILED after ${times.at(-1)!.toFixed(0)}s — ${err.code}: ${err.message}`);
        if (err.issues?.length) console.log(`BLOCKING ISSUES: ${err.issues.map((x) => `${x.code}:${x.detail}`).join(", ")}`);
      }
    }
    const status = issues.length ? "failed" : "passed";
    const seconds = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    console.log(`\n>>> ${lang}: ${status.toUpperCase()} (avg ${seconds}s)${issues.length ? " — " + issues.join(" | ") : ""}`);
  }
}
main();
