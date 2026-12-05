import type { MatchSuggestion } from "@/lib/patients/matching";
import type { ClinicalRule, ReportReview } from "@/lib/clinical/types";
import type { ReportSummary, SummaryContent, Language, SummaryFacts } from "@/lib/summary/types";
import type { LinkReportInput, Patient, PatientInput, PatientSummary, VerifiedReport } from "@/lib/patients/types";

/**
 * Storage abstraction used by pages and API routes.
 * Implementation: SQLite via Prisma (LOCAL DEMONSTRATION), acting as the signed-in nurse.
 */
export interface PatientStore {
  readonly kind: "sqlite";
  listPatients(query?: string): Promise<PatientSummary[]>;
  getPatient(id: string): Promise<PatientSummary | null>;
  suggestMatches(
    probe: { name?: string | null; age?: number | null; gender?: string | null; phone?: string | null },
    excludeId?: string
  ): Promise<(MatchSuggestion & { patient: PatientSummary })[]>;
  createPatient(input: PatientInput, opts?: { acknowledgeMatches?: boolean }): Promise<Patient>;
  updatePatient(id: string, input: PatientInput): Promise<Patient>;
  linkReport(input: LinkReportInput, file: UploadedFile | null): Promise<{ report: VerifiedReport; alreadySaved: boolean }>;
  listReports(patientId?: string): Promise<VerifiedReport[]>;
  getReport(id: string): Promise<VerifiedReport | null>;
  /** Original document bytes (private storage; served only to signed-in nurses). */
  readDocument(reportId: string): Promise<{ bytes: Uint8Array; mime: string; name: string } | null>;
  /** Approved clinical rules (engine still checks effective dates). */
  getApprovedRules(): Promise<ClinicalRule[]>;
  /** All rules incl. drafts/retired, for the read-only rules page. */
  listAllRules(): Promise<ClinicalRule[]>;
  /** Record that the current nurse reviewed the report (not treatment, not resolution). */
  acknowledgeReview(reportId: string): Promise<ReportReview>;
  /** All summary revisions for a report (newest first). */
  listSummaries(reportId: string): Promise<ReportSummary[]>;
  getSummary(summaryId: string): Promise<ReportSummary | null>;
  createSummaryDraft(
    input: { report_id: string; patient_id: string; language: Language; content: SummaryContent; facts: SummaryFacts; model: string; generated_at: string },
    action?: "generated" | "revised"
  ): Promise<ReportSummary>;
  updateSummaryDraft(summaryId: string, content: SummaryContent): Promise<ReportSummary>;
  approveSummary(summaryId: string, content: SummaryContent): Promise<ReportSummary>;
  /** Permanently delete a patient, all their reports/results/history and original documents. */
  deletePatient(id: string): Promise<DeletePatientResult>;
  /** Audit a WhatsApp share prepared by the current nurse (masked number only; no message content). */
  recordWhatsAppShare(summaryId: string, phoneMasked: string, language: string): Promise<{ share_id: string }>;
}

export interface DeletePatientResult {
  patient_id: string;
  reports: number;
  test_results: number;
  summaries: number;
  documents_deleted: number;
  documents_missing: number;
  /** false if files were removed from the record but trash cleanup failed (logged for follow-up). */
  cleanup_complete: boolean;
}

export interface UploadedFile {
  bytes: Uint8Array;
  name: string;
  mime: string;
}

export type StoreErrorCode =
  | "VALIDATION"
  | "NOT_FOUND"
  | "POSSIBLE_DUPLICATE"
  | "DUPLICATE_REPORT"
  | "NOT_VERIFIED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "DB_UNAVAILABLE"
  | "NOT_CONFIGURED"
  | "STORAGE_FAILED";

export const STORE_ERROR_STATUS: Record<StoreErrorCode, number> = {
  VALIDATION: 400,
  NOT_FOUND: 404,
  POSSIBLE_DUPLICATE: 409,
  DUPLICATE_REPORT: 409,
  NOT_VERIFIED: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  DB_UNAVAILABLE: 503,
  NOT_CONFIGURED: 503,
  STORAGE_FAILED: 500,
};

/** Structural check. `instanceof` is unreliable across per-route bundles in dev. */
export function isStoreError(e: unknown): e is StoreError {
  return e instanceof Error && e.name === "StoreError" && typeof (e as StoreError).code === "string";
}

export class StoreError extends Error {
  constructor(
    public code: StoreErrorCode,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "StoreError";
  }
}
