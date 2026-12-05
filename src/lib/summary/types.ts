import { z } from "zod";

export const LANGUAGES = ["en", "kn", "hi"] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_NAME: Record<Language, string> = { en: "English", kn: "ಕನ್ನಡ (Kannada)", hi: "हिन्दी (Hindi)" };

/** AI-written prose sections (A–E). Section F (important note) is fixed text, never AI. */
export const SECTION_KEYS = ["overview", "findings", "attention", "normal", "understanding"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

const section = z.string().trim().max(2500);
export const summaryContentSchema = z.object({
  overview: section,
  findings: section,
  attention: section,
  normal: section,
  understanding: section,
});
export type SummaryContent = z.infer<typeof summaryContentSchema>;

export type WarningCode =
  // Blocking: the summary is invalid and can never be saved from generation or approved.
  | "UNKNOWN_NUMBER"
  | "MISSING_FINDING"
  | "MISSING_VALUE"
  | "MISSING_UNIT"
  | "EMPTY_SECTION"
  | "WRONG_SCRIPT"
  // Advisory: heuristic wording checks the nurse must explicitly acknowledge.
  | "MEDICATION_OR_TREATMENT"
  | "DIAGNOSIS_LANGUAGE"
  | "REASSURANCE";

export const BLOCKING_CODES: ReadonlySet<WarningCode> = new Set(["UNKNOWN_NUMBER", "MISSING_FINDING", "MISSING_VALUE", "MISSING_UNIT", "EMPTY_SECTION", "WRONG_SCRIPT"]);
export interface SummaryWarning {
  code: WarningCode;
  message: string;
  /** The offending text or test name. */
  detail: string;
  /** Blocking issues must be fixed (edited) before approval; advisory ones acknowledged. */
  blocking: boolean;
}

export type SummaryStatus = "draft" | "approved";

export interface ReportSummary {
  summary_id: string;
  report_id: string;
  patient_id: string;
  language: Language;
  status: SummaryStatus;
  content: SummaryContent;
  /** Deterministic facts the summary was generated from (values, units, ranges, classifications). */
  facts: SummaryFacts;
  model: string;
  generated_at: string;
  updated_at: string;
  edited: boolean;
  approved_by_name: string | null;
  approved_at: string | null;
  revision: number;
}

export interface FactResult {
  test_name: string;
  result: string | null;
  unit: string | null;
  reference_range: string | null;
  severity: "red" | "orange" | "yellow" | "green" | "grey";
  reason: string;
}

export interface SummaryFacts {
  /** From the nurse-verified patient record (not from the AI or the printed report). */
  patient_name: string | null;
  report_type: string | null;
  hospital_or_lab: string | null;
  report_date: string | null;
  overall: FactResult["severity"];
  results: FactResult[];
  missing: string[];
  classification_at: string;
}
