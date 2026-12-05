/**
 * SQLite (Prisma) implementation of PatientStore — LOCAL DEMONSTRATION.
 *
 * SQLite has no row-level security, so access rules
 * are enforced here, in one place:
 *  - only confirmed, fully verified reports are saved (both confirmations, no uncertain rows);
 *  - reports, test results, classifications and reviews are append-only (no update/delete code paths);
 *  - approved summaries are immutable (edits create a new revision);
 *  - every change writes an AuditEvent.
 * Failures throw StoreError; there is no silent fallback.
 */
import { classifyReport } from "@/lib/clinical/engine";
import { clinicalRuleSchema, type ClinicalRule, type ReportReview } from "@/lib/clinical/types";
import {
  purgeStagedDocuments,
  readDocument,
  removeUnlinkedDocument,
  restoreStagedDocuments,
  saveDocument,
  sha256,
  stageDocumentsForDeletion,
  StorageError,
} from "@/lib/files/storage";
import { searchPatients, suggestMatches } from "@/lib/patients/matching";
import { parsePrintedDate } from "@/lib/patients/parse";
import { patientAge, patientInputSchema, type LinkReportInput, type Patient, type PatientInput, type PatientSummary } from "@/lib/patients/types";
import type { ReportSummary, SummaryContent } from "@/lib/summary/types";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db/client";
import { generateId, mapDbError, REPORT_INCLUDE, rowToPatient, rowToReport, rowToSummary, sortReports, type ReportRow } from "./mappers";
import { StoreError, type DeletePatientResult, type PatientStore, type UploadedFile } from "./types";

/** File operations used by deletePatient (injectable so failures can be tested). */
export const defaultFileOps = { stage: stageDocumentsForDeletion, restore: restoreStagedDocuments, purge: purgeStagedDocuments };
export type FileOps = typeof defaultFileOps;

export interface StoreNurse {
  userId: string;
  fullName: string;
  phcId: string;
}

const json = (v: unknown) => v as Prisma.InputJsonValue;

export class PrismaStore implements PatientStore {
  readonly kind = "sqlite" as const;

  constructor(
    private prisma: Db,
    private nurse: StoreNurse,
    private files: FileOps = defaultFileOps
  ) {}

  private async run<T>(fn: () => Promise<T>, fallback?: string): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Error && (e.name === "StoreError" || e.name === "StorageError")) throw e;
      throw mapDbError(e, fallback);
    }
  }

  private audit(tx: Prisma.TransactionClient | Db, action: string, entityType: string, entityId: string, details?: unknown) {
    return tx.auditEvent.create({
      data: { action, entityType, entityId, actorId: this.nurse.userId, actorName: this.nurse.fullName, details: details === undefined ? undefined : json(details) },
    });
  }

  /* ---------- patients ---------- */

  private async allPatients(): Promise<Patient[]> {
    const rows = await this.prisma.patient.findMany({ where: { phcId: this.nurse.phcId }, orderBy: { updatedAt: "desc" } });
    return rows.map(rowToPatient);
  }

  private async summarise(patients: Patient[]): Promise<PatientSummary[]> {
    const ids = patients.map((p) => p.patient_id);
    const reports = ids.length
      ? await this.prisma.report.findMany({ where: { patientId: { in: ids } }, select: { patientId: true, reportDate: true, uploadDate: true } })
      : [];
    const by = new Map<string, string[]>();
    for (const r of reports) by.set(r.patientId, [...(by.get(r.patientId) ?? []), r.reportDate ?? r.uploadDate.toISOString().slice(0, 10)]);
    return patients.map((p) => {
      const ds = (by.get(p.patient_id) ?? []).sort();
      return { ...p, report_count: ds.length, last_report_date: ds.at(-1) ?? null };
    });
  }

  private validate(input: PatientInput) {
    const parsed = patientInputSchema.safeParse(input);
    if (!parsed.success) throw new StoreError("VALIDATION", "Some patient details are invalid.", parsed.error.flatten().fieldErrors);
    return parsed.data;
  }

  listPatients(query?: string) {
    return this.run(async () => {
      const all = await this.allPatients();
      return this.summarise(query ? searchPatients(all, query) : all);
    });
  }

  getPatient(id: string) {
    return this.run(async () => {
      const row = await this.prisma.patient.findFirst({ where: { patientId: id, phcId: this.nurse.phcId } });
      return row ? (await this.summarise([rowToPatient(row)]))[0] : null;
    });
  }

  suggestMatches(probe: Parameters<PatientStore["suggestMatches"]>[0], excludeId?: string) {
    return this.run(async () => {
      const pool = (await this.allPatients()).filter((p) => p.patient_id !== excludeId);
      const matches = suggestMatches(pool, probe);
      if (!matches.length) return [];
      const summaries = await this.summarise(pool.filter((p) => matches.some((m) => m.patient_id === p.patient_id)));
      return matches.map((m) => ({ ...m, patient: summaries.find((s) => s.patient_id === m.patient_id)! }));
    });
  }

  createPatient(input: PatientInput, opts: { acknowledgeMatches?: boolean } = {}) {
    return this.run(async () => {
      const d = this.validate(input);
      if (!opts.acknowledgeMatches) {
        const matches = suggestMatches(await this.allPatients(), { name: d.full_name, age: d.age_years, gender: d.gender, phone: d.phone }).filter(
          (m) => m.reasons.includes("same_name") || m.reasons.includes("similar_name")
        );
        // Same phone alone is NOT a duplicate (families share phones); patients are never merged.
        if (matches.length) throw new StoreError("POSSIBLE_DUPLICATE", "A patient with a similar name already exists.", matches);
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const patientId = generateId("P");
        if (await this.prisma.patient.findUnique({ where: { patientId } })) continue;
        const row = await this.prisma.$transaction(async (tx) => {
          const p = await tx.patient.create({
            data: {
              patientId,
              phcId: this.nurse.phcId,
              fullName: d.full_name,
              ageYears: d.age_years,
              dateOfBirth: d.date_of_birth,
              gender: d.gender,
              phone: d.phone,
              address: d.address,
              createdById: this.nurse.userId,
            },
          });
          await this.audit(tx, "patient.create", "patient", patientId);
          return p;
        });
        return rowToPatient(row);
      }
      throw new StoreError("DB_UNAVAILABLE", "Could not generate a unique Patient ID. Please try again.");
    }, "Could not register the patient.");
  }

  updatePatient(id: string, input: PatientInput) {
    return this.run(async () => {
      const d = this.validate(input);
      const existing = await this.prisma.patient.findFirst({ where: { patientId: id, phcId: this.nurse.phcId } });
      if (!existing) throw new StoreError("NOT_FOUND", "Patient not found.");
      const row = await this.prisma.$transaction(async (tx) => {
        // Patient ID, PHC and creation details are never written here.
        const p = await tx.patient.update({
          where: { patientId: id },
          data: { fullName: d.full_name, ageYears: d.age_years, dateOfBirth: d.date_of_birth, gender: d.gender, phone: d.phone, address: d.address },
        });
        await this.audit(tx, "patient.update", "patient", id, { changed: Object.keys(d) });
        return p;
      });
      return rowToPatient(row);
    }, "Could not save the changes.");
  }

  /* ---------- reports ---------- */

  linkReport(input: LinkReportInput, file: UploadedFile | null) {
    return this.run(async () => {
      // 0. Verification gate (also enforced by the API schema).
      if (input.extraction_confirmed !== true || input.patient_confirmed !== true) {
        throw new StoreError("NOT_VERIFIED", "Extraction and patient identity must both be confirmed by a nurse.");
      }
      if (input.extraction.tests.some((t) => t.confidence !== "clear")) {
        throw new StoreError("NOT_VERIFIED", "All test results must be verified (no uncertain rows).");
      }

      // 1. Idempotency.
      const existing = await this.prisma.report.findUnique({ where: { submissionId: input.submission_id }, include: REPORT_INCLUDE });
      if (existing) return { report: rowToReport(existing as unknown as ReportRow), alreadySaved: true };

      // 2. Patient must exist in this PHC.
      const patientRow = await this.prisma.patient.findFirst({ where: { patientId: input.patient_id, phcId: this.nurse.phcId } });
      if (!patientRow) throw new StoreError("NOT_FOUND", "Patient not found.");

      // 3. Same document already stored?
      const hash = file ? sha256(file.bytes) : null;
      if (hash) {
        const dup = await this.prisma.report.findUnique({ where: { documentSha256: hash }, select: { reportId: true, patientId: true } });
        if (dup) throw new StoreError("DUPLICATE_REPORT", "This exact document has already been saved.", { report_id: dup.reportId, patient_id: dup.patientId });
      }

      // 4. Deterministic classification with rules approved right now → immutable snapshot.
      const p = rowToPatient(patientRow);
      const classification = classifyReport(
        input.extraction.tests,
        { age_years: patientAge(p), sex: p.gender === "female" || p.gender === "male" ? p.gender : null },
        await this.getApprovedRules(),
        { reportVerified: true }
      );

      // 5. Store original document privately (never overwrites).
      let reportId = generateId("R");
      while (await this.prisma.report.findUnique({ where: { reportId }, select: { reportId: true } })) reportId = generateId("R");
      let doc: Awaited<ReturnType<typeof saveDocument>> | null = null;
      if (file) {
        try {
          doc = await saveDocument(input.patient_id, reportId, file.bytes, file.mime);
        } catch (e) {
          if (e instanceof StorageError && e.code === "VALIDATION") throw new StoreError("VALIDATION", e.message);
          throw new StoreError("STORAGE_FAILED", "The original document could not be stored. Nothing was saved.");
        }
      }

      // 6. Report + tests + verification record + classification in ONE transaction.
      const x = input.extraction;
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.report.create({
            data: {
              reportId,
              patientId: input.patient_id,
              phcId: this.nurse.phcId,
              documentType: x.document.document_type,
              hospitalOrLab: x.document.hospital_or_lab,
              doctorName: x.document.doctor_name,
              reportDate: parsePrintedDate(x.document.report_date),
              reportDatePrinted: x.document.report_date,
              verifiedById: this.nurse.userId,
              verifiedByName: this.nurse.fullName,
              documentPath: doc?.path ?? null,
              documentName: file ? file.name.slice(0, 200) : null,
              documentMime: doc?.mime ?? null,
              documentSize: doc?.size ?? null,
              documentSha256: doc?.sha256 ?? null,
              submissionId: input.submission_id,
              extractedReportData: json({ patient: x.patient, document: x.document, tests: x.tests, extraction_notes: x.extraction_notes }),
              tests: {
                create: x.tests.map((t, i) => ({
                  position: i,
                  testName: t.test_name,
                  result: t.result,
                  unit: t.unit,
                  referenceRange: t.reference_range,
                  sourceText: t.source_text,
                  confidence: t.confidence,
                })),
              },
              verifications: {
                create: { kind: "in_app", nurseId: this.nurse.userId, nurseName: this.nurse.fullName, extractionConfirmed: true, patientConfirmed: true },
              },
              classifications: {
                create: {
                  overallSeverity: classification.overall,
                  verificationComplete: classification.verification.complete,
                  thresholdsActive: classification.thresholds_active,
                  ruleset: json(classification.ruleset),
                  classification: json(classification),
                  classifiedById: this.nurse.userId,
                  classifiedAt: new Date(classification.classified_at),
                  results: {
                    create: classification.results.map((r, i) => ({
                      position: i,
                      testName: r.test_name,
                      severity: r.severity,
                      reason: r.reason,
                      ruleId: r.rule_id,
                      ruleVersion: r.rule_version,
                      referenceRange: r.reference_range,
                      unit: r.unit,
                      verified: r.verified,
                    })),
                  },
                },
              },
            },
          });
          await tx.patient.update({ where: { patientId: input.patient_id }, data: { updatedAt: new Date() } });
          await this.audit(tx, "report.save", "report", reportId, { patient_id: input.patient_id, overall: classification.overall });
        });
      } catch (e) {
        if (doc) await removeUnlinkedDocument(doc.path);
        throw mapDbError(e, "The report could not be saved.");
      }
      const saved = await this.getReport(reportId);
      if (!saved) throw new StoreError("DB_UNAVAILABLE", "The report was saved but could not be read back. Refresh the patient profile.");
      return { report: saved, alreadySaved: false };
    }, "The report could not be saved.");
  }

  listReports(patientId?: string) {
    return this.run(async () => {
      const rows = await this.prisma.report.findMany({ where: { phcId: this.nurse.phcId, ...(patientId ? { patientId } : {}) }, include: REPORT_INCLUDE });
      return sortReports(rows.map((r) => rowToReport(r as unknown as ReportRow)));
    });
  }

  getReport(id: string) {
    return this.run(async () => {
      const row = await this.prisma.report.findFirst({ where: { reportId: id, phcId: this.nurse.phcId }, include: REPORT_INCLUDE });
      return row ? rowToReport(row as unknown as ReportRow) : null;
    });
  }

  readDocument(reportId: string) {
    return this.run(async () => {
      const r = await this.prisma.report.findFirst({ where: { reportId, phcId: this.nurse.phcId }, select: { documentPath: true, documentMime: true, documentName: true, documentSha256: true } });
      if (!r?.documentPath || !r.documentMime) return null;
      try {
        const bytes = await readDocument(r.documentPath);
        if (r.documentSha256 && sha256(bytes) !== r.documentSha256) throw new StoreError("STORAGE_FAILED", "The stored document failed its integrity check.");
        return { bytes, mime: r.documentMime, name: r.documentName ?? r.documentPath.split("/").pop()! };
      } catch (e) {
        if (e instanceof StorageError && e.code === "NOT_FOUND") return null;
        throw e;
      }
    });
  }

  /* ---------- clinical rules & reviews ---------- */

  private parseRules(rows: Awaited<ReturnType<Db["clinicalRule"]["findMany"]>>): ClinicalRule[] {
    const out: ClinicalRule[] = [];
    for (const r of rows) {
      const parsed = clinicalRuleSchema.safeParse({
        rule_id: r.ruleId,
        version: r.version,
        analyte_code: r.analyteCode,
        test_names: r.testNames,
        units: r.units,
        age_min_years: r.ageMinYears,
        age_max_years: r.ageMaxYears,
        sex: r.sex,
        critical_low: r.criticalLow,
        critical_high: r.criticalHigh,
        urgent_low: r.urgentLow,
        urgent_high: r.urgentHigh,
        escalation_instruction: r.escalationInstruction,
        source: r.source,
        status: r.status,
        approved_by_name: r.approvedByName,
        approved_at: r.approvedAt?.toISOString() ?? null,
        effective_from: r.effectiveFrom,
        effective_to: r.effectiveTo,
      });
      if (parsed.success) out.push(parsed.data);
      else console.warn("[clinical-rules] skipped a rule that failed validation"); // never guess thresholds
    }
    return out;
  }

  getApprovedRules() {
    return this.run(async () => this.parseRules(await this.prisma.clinicalRule.findMany({ where: { status: "approved" } })), "Clinical rules could not be loaded.");
  }

  listAllRules() {
    return this.run(async () => this.parseRules(await this.prisma.clinicalRule.findMany({ orderBy: [{ ruleId: "asc" }, { version: "desc" }] })), "Clinical rules could not be loaded.");
  }

  acknowledgeReview(reportId: string) {
    return this.run(async () => {
      const report = await this.getReport(reportId);
      if (!report) throw new StoreError("NOT_FOUND", "Report not found.");
      const v = await this.prisma.$transaction(async (tx) => {
        const row = await tx.reportReview.create({
          data: {
            reportId,
            classificationId: report.classification_id,
            severityAtReview: report.classification?.overall ?? "grey",
            reviewedById: this.nurse.userId,
            reviewedByName: this.nurse.fullName,
          },
        });
        await this.audit(tx, "report.review", "report", reportId, { severity: row.severityAtReview });
        return row;
      });
      return {
        review_id: v.id,
        report_id: reportId,
        reviewed_by_name: v.reviewedByName,
        reviewed_at: v.reviewedAt.toISOString(),
        severity_at_review: v.severityAtReview as ReportReview["severity_at_review"],
        classification_at: report.classification?.classified_at ?? null,
      };
    }, "The review could not be recorded.");
  }

  /* ---------- patient summaries ---------- */

  private async ownSummary(summaryId: string) {
    return this.prisma.reportSummary.findFirst({ where: { id: summaryId, report: { phcId: this.nurse.phcId } } });
  }

  listSummaries(reportId: string) {
    return this.run(async () => {
      const rows = await this.prisma.reportSummary.findMany({ where: { reportId, report: { phcId: this.nurse.phcId } }, orderBy: { revision: "desc" } });
      return rows.map(rowToSummary);
    }, "Summaries could not be loaded.");
  }

  getSummary(summaryId: string) {
    return this.run(async () => {
      const row = await this.ownSummary(summaryId);
      return row ? rowToSummary(row) : null;
    }, "The summary could not be loaded.");
  }

  createSummaryDraft(input: Parameters<PatientStore["createSummaryDraft"]>[0], action: "generated" | "revised" = "generated") {
    return this.run(async () => {
      const report = await this.prisma.report.findFirst({ where: { reportId: input.report_id, phcId: this.nurse.phcId }, select: { patientId: true } });
      if (!report || report.patientId !== input.patient_id) throw new StoreError("NOT_FOUND", "Report not found.");
      const row = await this.prisma.$transaction(async (tx) => {
        const prev = await tx.reportSummary.findFirst({ where: { reportId: input.report_id, language: input.language }, orderBy: { revision: "desc" }, select: { revision: true } });
        const s = await tx.reportSummary.create({
          data: {
            reportId: input.report_id,
            patientId: input.patient_id,
            language: input.language,
            revision: (prev?.revision ?? 0) + 1,
            status: "draft",
            content: json(input.content),
            facts: json(input.facts),
            model: input.model,
            generatedAt: new Date(input.generated_at),
            createdById: this.nurse.userId,
            events: { create: { action, actorId: this.nurse.userId, actorName: this.nurse.fullName, contentSnapshot: json(input.content) } },
          },
        });
        await this.audit(tx, `summary.${action}`, "summary", s.id, { report_id: input.report_id, language: input.language, revision: s.revision });
        return s;
      });
      return rowToSummary(row);
    }, "The summary could not be saved.");
  }

  private async changeDraft(summaryId: string, content: SummaryContent, approve: boolean) {
    const s = await this.ownSummary(summaryId);
    if (!s) throw new StoreError("NOT_FOUND", "Summary not found.");
    if (s.status !== "draft") throw new StoreError("VALIDATION", "Approved summaries cannot be changed. Edit to create a new revision.");
    const changed = JSON.stringify(s.content) !== JSON.stringify(content);
    const row = await this.prisma.$transaction(async (tx) => {
      const u = await tx.reportSummary.update({
        where: { id: summaryId, status: "draft" },
        data: {
          content: json(content),
          edited: s.edited || changed,
          ...(approve ? { status: "approved", approvedById: this.nurse.userId, approvedByName: this.nurse.fullName, approvedAt: new Date() } : {}),
        },
      });
      if (changed) await tx.summaryApprovalEvent.create({ data: { summaryId, action: "edited", actorId: this.nurse.userId, actorName: this.nurse.fullName, contentSnapshot: json(content) } });
      if (approve) await tx.summaryApprovalEvent.create({ data: { summaryId, action: "approved", actorId: this.nurse.userId, actorName: this.nurse.fullName, contentSnapshot: json(content) } });
      await this.audit(tx, approve ? "summary.approve" : "summary.edit", "summary", summaryId, { revision: u.revision, language: u.language });
      return u;
    });
    return rowToSummary(row);
  }

  updateSummaryDraft(summaryId: string, content: SummaryContent) {
    return this.run(() => this.changeDraft(summaryId, content, false), "The summary could not be saved.");
  }

  approveSummary(summaryId: string, content: SummaryContent): Promise<ReportSummary> {
    return this.run(() => this.changeDraft(summaryId, content, true), "The summary could not be approved.");
  }

  /* ---------- patient deletion ---------- */

  deletePatient(id: string): Promise<DeletePatientResult> {
    return this.run(async () => {
      // Only a patient in this nurse's PHC; IDs come from the URL, never file paths.
      const patient = await this.prisma.patient.findFirst({ where: { patientId: id, phcId: this.nurse.phcId }, select: { patientId: true } });
      if (!patient) throw new StoreError("NOT_FOUND", "Patient not found. They may already have been deleted.");

      const reports = await this.prisma.report.findMany({ where: { patientId: id }, select: { reportId: true, documentPath: true } });
      const reportIds = reports.map((r) => r.reportId);
      const docPaths = reports.map((r) => r.documentPath).filter((x): x is string => !!x);
      // Never touch a file another patient's report still points to.
      if (docPaths.length) {
        const shared = await this.prisma.report.count({ where: { documentPath: { in: docPaths }, patientId: { not: id } } });
        if (shared) throw new StoreError("VALIDATION", "A document is shared with another patient's record; deletion stopped.");
      }

      // 1. Move documents to a private trash folder (reversible).
      let staged: Awaited<ReturnType<FileOps["stage"]>>;
      try {
        staged = await this.files.stage(id, docPaths);
      } catch {
        throw new StoreError("STORAGE_FAILED", "The patient's documents could not be prepared for deletion. Nothing was deleted.");
      }

      // 2. Delete all records in ONE transaction (children without cascade first).
      let counts: { tests: number; summaries: number };
      try {
        counts = await this.prisma.$transaction(async (tx) => {
          const tests = await tx.testResult.count({ where: { reportId: { in: reportIds } } });
          const summaries = await tx.reportSummary.count({ where: { patientId: id } });
          await tx.whatsAppShareAudit.deleteMany({ where: { patientId: id } });
          await tx.reportReview.deleteMany({ where: { reportId: { in: reportIds } } });
          await tx.reportSummary.deleteMany({ where: { patientId: id } }); // events cascade
          await tx.report.deleteMany({ where: { patientId: id } }); // tests, verifications, classifications cascade
          const del = await tx.patient.deleteMany({ where: { patientId: id, phcId: this.nurse.phcId } });
          if (del.count !== 1) throw new StoreError("NOT_FOUND", "Patient not found.");
          await this.audit(tx, "patient.delete", "patient", id, { reports: reportIds.length, tests, summaries, documents: docPaths.length });
          return { tests, summaries };
        });
      } catch (e) {
        await this.files.restore(staged); // put documents back — nothing deleted
        throw e;
      }

      // 3. Permanently remove the staged documents.
      const cleanup_complete = await this.files.purge(staged);
      if (!cleanup_complete) console.error(`[patients:delete] trash cleanup failed for ${id}; remove ${staged.dir} manually`);
      return {
        patient_id: id,
        reports: reportIds.length,
        test_results: counts.tests,
        summaries: counts.summaries,
        documents_deleted: staged.moved.length,
        documents_missing: staged.missing.length,
        cleanup_complete,
      };
    }, "The patient could not be deleted.");
  }

  /* ---------- WhatsApp share audit ---------- */

  recordWhatsAppShare(summaryId: string, phoneMasked: string, language: string) {
    return this.run(async () => {
      const summary = await this.prisma.reportSummary.findFirst({ where: { id: summaryId, report: { phcId: this.nurse.phcId } }, select: { id: true, patientId: true, status: true } });
      if (!summary) throw new StoreError("NOT_FOUND", "Summary not found.");
      if (summary.status !== "approved") throw new StoreError("NOT_VERIFIED", "Only nurse-approved summaries can be shared.");
      const row = await this.prisma.$transaction(async (tx) => {
        const r = await tx.whatsAppShareAudit.create({
          data: { summaryId, patientId: summary.patientId, sharedById: this.nurse.userId, phoneMasked, status: "prepared" },
        });
        await this.audit(tx, "summary.share_whatsapp", "summary", summaryId, { language, phone: phoneMasked });
        return r;
      });
      return { share_id: row.id };
    }, "The share could not be recorded.");
  }
}
