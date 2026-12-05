import { classifyReport, resolveReportClassification } from "./engine";
import { SEVERITY_RANK, type ClinicalRule, type ReportClassification, type Severity } from "./types";
import { patientAge, type Patient, type VerifiedReport } from "@/lib/patients/types";

export interface ReportView {
  report: VerifiedReport;
  classification: ReportClassification;
  /** "snapshot" = stored at save time; "computed_now" = no snapshot, classified with today's rules. */
  source: "snapshot" | "computed_now";
  /** Reviewed after the classification shown? (Review ≠ treated/resolved.) */
  reviewed: boolean;
  needsReview: boolean;
}

export function contextFor(p: Pick<Patient, "age_years" | "date_of_birth" | "created_at" | "gender"> | null | undefined) {
  return {
    age_years: p ? patientAge(p) : null,
    sex: p?.gender === "female" || p?.gender === "male" ? p.gender : null,
  } as const;
}

export function viewReport(report: VerifiedReport, patient: Patient | null | undefined, rules: ClinicalRule[]): ReportView {
  const { classification, source } = resolveReportClassification(report.classification, () =>
    classifyReport(report.tests, contextFor(patient), rules, { reportVerified: report.status === "verified" })
  );
  const reviewed =
    source === "snapshot"
      ? report.reviews.some((r) => r.reviewed_at >= classification.classified_at)
      : report.reviews.length > 0;
  const needsReview = ["red", "orange", "yellow"].includes(classification.overall) && !reviewed;
  return { report, classification, source, reviewed, needsReview };
}

export function bySeverityThenUpload(a: ReportView, b: ReportView) {
  return (
    SEVERITY_RANK[b.classification.overall] - SEVERITY_RANK[a.classification.overall] ||
    b.report.uploaded_at.localeCompare(a.report.uploaded_at)
  );
}

export function countBy(views: ReportView[]) {
  const c: Record<Severity, number> = { red: 0, orange: 0, yellow: 0, green: 0, grey: 0 };
  for (const v of views) c[v.classification.overall]++;
  return {
    ...c,
    notReviewed: views.filter((v) => v.needsReview).length,
    verificationIncomplete: views.filter((v) => !v.classification.verification.complete).length,
  };
}
