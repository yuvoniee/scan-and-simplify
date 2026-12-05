import type { ReportClassification } from "@/lib/clinical/types";
import type { VerifiedReport } from "@/lib/patients/types";
import type { FactResult, SummaryFacts } from "./types";

/**
 * Deterministic facts passed to the model. Urgency comes ONLY from the stored /
 * rule-based classification — the model explains it, never computes it.
 */
export function buildFacts(report: VerifiedReport, classification: ReportClassification, patientName: string | null = null): SummaryFacts {
  const results: FactResult[] = classification.results.map((r, i) => ({
    test_name: r.test_name ?? report.tests[i]?.test_name ?? "Unnamed test",
    result: r.result,
    unit: r.unit,
    reference_range: r.reference_range,
    severity: r.severity,
    reason: r.reason,
  }));
  const missing: string[] = [];
  if (!report.document_type) missing.push("report type");
  if (!report.hospital_or_lab) missing.push("hospital or laboratory");
  if (!report.report_date_printed) missing.push("report date");
  for (const r of results) {
    if (!r.result) missing.push(`result for ${r.test_name}`);
    else if (!r.reference_range) missing.push(`printed reference range for ${r.test_name}`);
  }
  return {
    patient_name: patientName,
    report_type: report.document_type,
    hospital_or_lab: report.hospital_or_lab,
    report_date: report.report_date_printed,
    overall: classification.overall,
    results,
    missing,
    classification_at: classification.classified_at,
  };
}

/** Every number that legitimately appears in the facts (values, ranges, dates). */
export function allowedNumbers(f: SummaryFacts): Set<string> {
  const text = [f.report_date, ...f.results.flatMap((r) => [r.result, r.reference_range, r.unit, r.test_name])].filter(Boolean).join(" ");
  return new Set(extractNumbers(text));
}

/** Western digits only; normalises "1,200" → "1200" and "12.0" → "12". */
export function extractNumbers(text: string): string[] {
  return (text.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n)));
}
