/**
 * Pure helpers: ID generation, Prisma row → app model conversion, error mapping.
 * No I/O — unit-tested directly.
 */
import { randomBytes } from "node:crypto";
import type { ReportClassification, ReportReview } from "@/lib/clinical/types";
import type { Patient, VerifiedReport } from "@/lib/patients/types";
import type { ReportSummary } from "@/lib/summary/types";
import { StoreError } from "./types";

// Crockford base32 without I, L, O, U — same format as all earlier IDs.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export function generateId(prefix: "P" | "R"): string {
  let s = "";
  for (const b of randomBytes(8)) s += ALPHABET[b % 32];
  return `${prefix}-${s}`;
}

const iso = (d: Date | string) => (typeof d === "string" ? d : d.toISOString());

/* ---------------- row shapes (subset of Prisma models) ---------------- */

export interface PatientRow {
  patientId: string;
  fullName: string;
  ageYears: number | null;
  dateOfBirth: string | null;
  gender: string | null;
  phone: string | null;
  address: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReportRow {
  reportId: string;
  patientId: string;
  documentType: string | null;
  hospitalOrLab: string | null;
  doctorName: string | null;
  reportDate: string | null;
  reportDatePrinted: string | null;
  uploadDate: Date;
  verifiedAt: Date;
  verifiedByName: string;
  documentPath: string | null;
  documentName: string | null;
  documentMime: string | null;
  documentSize: number | null;
  documentSha256: string | null;
  submissionId: string;
  extractedReportData: unknown;
  tests: { position: number; testName: string | null; result: string | null; unit: string | null; referenceRange: string | null; sourceText: string | null; confidence: string }[];
  classifications: { id: string; classification: unknown; classifiedAt: Date }[];
  reviews: { id: string; reviewedByName: string; reviewedAt: Date; severityAtReview: string; classificationId: string | null }[];
}

export const REPORT_INCLUDE = {
  tests: { orderBy: { position: "asc" } },
  classifications: { orderBy: { classifiedAt: "desc" } },
  reviews: { orderBy: { reviewedAt: "desc" } },
} as const;

export function rowToPatient(r: PatientRow): Patient {
  return {
    patient_id: r.patientId,
    full_name: r.fullName,
    age_years: r.ageYears,
    date_of_birth: r.dateOfBirth,
    gender: r.gender === "female" || r.gender === "male" || r.gender === "other" ? r.gender : null,
    phone: r.phone,
    address: r.address,
    created_at: iso(r.createdAt),
    updated_at: iso(r.updatedAt),
  };
}

export function rowToReport(r: ReportRow): VerifiedReport {
  const x = (r.extractedReportData ?? {}) as { patient?: VerifiedReport["printed_patient"]; extraction_notes?: string[] };
  const latest = r.classifications[0];
  return {
    report_id: r.reportId,
    patient_id: r.patientId,
    status: "verified",
    report_date_printed: r.reportDatePrinted,
    report_date: r.reportDate,
    uploaded_at: iso(r.uploadDate),
    verified_at: iso(r.verifiedAt),
    verified_by: r.verifiedByName,
    document_type: r.documentType,
    hospital_or_lab: r.hospitalOrLab,
    doctor_name: r.doctorName,
    printed_patient: x.patient ?? { name: null, age: null, gender: null, phone: null },
    tests: [...r.tests]
      .sort((a, b) => a.position - b.position)
      .map((t) => ({
        test_name: t.testName,
        result: t.result,
        unit: t.unit,
        reference_range: t.referenceRange,
        source_text: t.sourceText,
        confidence: t.confidence === "clear" ? "clear" : "uncertain",
      })),
    extraction_notes: x.extraction_notes ?? [],
    file:
      r.documentPath && r.documentSha256
        ? { name: r.documentName ?? r.documentPath.split("/").pop()!, mime: r.documentMime ?? "application/octet-stream", size: r.documentSize ?? 0, sha256: r.documentSha256 }
        : null,
    submission_id: r.submissionId,
    classification: (latest?.classification as ReportClassification | undefined) ?? null,
    classification_id: latest?.id ?? null,
    reviews: r.reviews.map(
      (v): ReportReview => ({
        review_id: v.id,
        report_id: r.reportId,
        reviewed_by_name: v.reviewedByName,
        reviewed_at: iso(v.reviewedAt),
        severity_at_review: v.severityAtReview as ReportReview["severity_at_review"],
        classification_at: (() => {
          const c = r.classifications.find((c) => c.id === v.classificationId);
          return c ? iso(c.classifiedAt) : null;
        })(),
      })
    ),
  };
}

export interface SummaryRow {
  id: string;
  reportId: string;
  patientId: string;
  language: string;
  status: string;
  content: unknown;
  facts: unknown;
  model: string;
  generatedAt: Date;
  updatedAt: Date;
  edited: boolean;
  approvedByName: string | null;
  approvedAt: Date | null;
  revision: number;
}

export function rowToSummary(s: SummaryRow): ReportSummary {
  return {
    summary_id: s.id,
    report_id: s.reportId,
    patient_id: s.patientId,
    language: s.language as ReportSummary["language"],
    status: s.status === "approved" ? "approved" : "draft",
    content: s.content as ReportSummary["content"],
    facts: s.facts as ReportSummary["facts"],
    model: s.model,
    generated_at: iso(s.generatedAt),
    updated_at: iso(s.updatedAt),
    edited: s.edited,
    approved_by_name: s.approvedByName,
    approved_at: s.approvedAt ? iso(s.approvedAt) : null,
    revision: s.revision,
  };
}

/** Sort newest first by report date (if parsed), else upload date. */
export function sortReports<T extends { report_date: string | null; uploaded_at: string }>(rs: T[]): T[] {
  return [...rs].sort((a, b) => (b.report_date ?? b.uploaded_at).localeCompare(a.report_date ?? a.uploaded_at));
}

/* ---------------- errors ---------------- */

/** Translate a Prisma / SQLite error into a nurse-safe StoreError. */
export function mapDbError(e: unknown, fallback = "The database request failed."): StoreError {
  if (process.env.DEBUG_DB_ERRORS) console.error("[db-debug]", JSON.stringify({ code: (e as { code?: string }).code, msg: (e as Error)?.message?.split(/\r?\n/).filter(Boolean).slice(-4) }));
  const err = e as { code?: string; message?: string; name?: string; meta?: { target?: unknown } };
  const msg = err?.message ?? "";
  if (err?.code === "P2021" || /no such table|relation .* does not exist/i.test(msg)) {
    return new StoreError("NOT_CONFIGURED", "The database is not set up. Run: npm run db:migrate");
  }
  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND|Connection terminated|too many clients|max clients reached|EMAXCONN|password authentication failed/i.test(msg) || ["P1001", "P1002", "P1017"].includes(err?.code ?? "") || err?.name === "PrismaClientInitializationError") {
    return new StoreError("DB_UNAVAILABLE", "The database could not be reached. Please try again.");
  }
  if (err?.code === "P2002") {
    const target = JSON.stringify(err.meta?.target ?? "") + msg;
    if (/documentSha256/i.test(target)) return new StoreError("DUPLICATE_REPORT", "This exact document has already been saved.");
    return new StoreError("VALIDATION", "A record with these details already exists.");
  }
  if (err?.code === "P2025") return new StoreError("NOT_FOUND", "Record not found.");
  if (err?.code === "P2003") return new StoreError("VALIDATION", "A linked record does not exist.");
  return new StoreError("DB_UNAVAILABLE", fallback);
}
