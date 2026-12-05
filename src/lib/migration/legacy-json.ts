/**
 * One-off, idempotent import of the legacy local JSON store (.data/store.json +
 * .data/files/) into SQLite. Synthetic data only.
 *
 * - Never modifies or deletes the legacy files; backs them up first.
 * - Preserves Patient IDs, Report IDs, submission IDs, test values/units/ranges and timestamps.
 * - Existing rows are never overwritten: identical → "skipped", different → "conflict".
 */
import { cp, mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db/client";
import { EXT, readDocument, saveDocument, sha256, StorageError } from "@/lib/files/storage";
import { parsePrintedDate } from "@/lib/patients/parse";
import type { Patient, VerifiedReport } from "@/lib/patients/types";

type Outcome = "migrated" | "skipped" | "conflict" | "failed";

export interface LegacyMigrationSummary {
  backupDir: string | null;
  found: { patients: number; reports: number; testResults: number; documents: number };
  patients: { id: string; outcome: Outcome; note?: string }[];
  reports: { id: string; outcome: Outcome; note?: string; document?: Outcome }[];
  verification: {
    patientsInDb: number;
    reportsInDb: number;
    testResultsInDb: number;
    relationshipsOk: boolean;
    documentsOk: number;
  };
  ok: boolean;
}

const legacySchema = z.object({
  notice: z.string().optional(),
  patients: z.array(z.custom<Patient>((v) => typeof v === "object" && v !== null && "patient_id" in v)),
  reports: z.array(z.custom<VerifiedReport>((v) => typeof v === "object" && v !== null && "report_id" in v)),
});

const json = (v: unknown) => v as Prisma.InputJsonValue;

export async function migrateLegacyJson(
  prisma: Db,
  opts: { legacyDir: string; backupRoot: string | null; phcId?: string }
): Promise<LegacyMigrationSummary> {
  const phcId = opts.phcId ?? "demo-phc";
  const raw = await readFile(path.join(opts.legacyDir, "store.json"), "utf8");
  const data = legacySchema.parse(JSON.parse(raw));
  if (!/synthetic/i.test(data.notice ?? "")) throw new Error("Legacy store is not marked as synthetic data; refusing to migrate.");

  // 1. Backup the legacy store and files (read-only copy).
  let backupDir: string | null = null;
  if (opts.backupRoot) {
    backupDir = path.join(opts.backupRoot, `legacy-json-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    await mkdir(backupDir, { recursive: true });
    await cp(path.join(opts.legacyDir, "store.json"), path.join(backupDir, "store.json"));
    await cp(path.join(opts.legacyDir, "files"), path.join(backupDir, "files"), { recursive: true }).catch(() => {});
  }

  const summary: LegacyMigrationSummary = {
    backupDir,
    found: {
      patients: data.patients.length,
      reports: data.reports.length,
      testResults: data.reports.reduce((n, r) => n + r.tests.length, 0),
      documents: data.reports.filter((r) => r.file).length,
    },
    patients: [],
    reports: [],
    verification: { patientsInDb: 0, reportsInDb: 0, testResultsInDb: 0, relationshipsOk: false, documentsOk: 0 },
    ok: false,
  };

  // 2. Patients.
  for (const p of data.patients) {
    try {
      const existing = await prisma.patient.findUnique({ where: { patientId: p.patient_id } });
      if (existing) {
        const same = existing.fullName === p.full_name && existing.phone === p.phone && existing.ageYears === p.age_years && existing.dateOfBirth === p.date_of_birth;
        summary.patients.push({ id: p.patient_id, outcome: same ? "skipped" : "conflict", note: same ? "Already migrated" : "Different record with this ID exists — left unchanged" });
        continue;
      }
      await prisma.$transaction([
        prisma.patient.create({
          data: {
            patientId: p.patient_id,
            phcId,
            fullName: p.full_name,
            ageYears: p.age_years,
            dateOfBirth: p.date_of_birth,
            gender: p.gender,
            phone: p.phone,
            address: p.address,
            createdById: null,
            createdAt: new Date(p.created_at),
            updatedAt: new Date(p.updated_at),
          },
        }),
        prisma.auditEvent.create({ data: { action: "legacy.import", entityType: "patient", entityId: p.patient_id, actorName: "migration script" } }),
      ]);
      summary.patients.push({ id: p.patient_id, outcome: "migrated" });
    } catch (e) {
      summary.patients.push({ id: p.patient_id, outcome: "failed", note: (e as Error).message.split("\n")[0] });
    }
  }

  // 3. Reports, tests, verification records, documents.
  for (const r of data.reports) {
    try {
      const existing = await prisma.report.findUnique({ where: { reportId: r.report_id }, select: { submissionId: true } });
      if (existing) {
        const same = existing.submissionId === r.submission_id;
        summary.reports.push({ id: r.report_id, outcome: same ? "skipped" : "conflict", note: same ? "Already migrated" : "Different report with this ID exists" });
        continue;
      }
      if (r.tests.some((t) => t.confidence !== "clear")) {
        summary.reports.push({ id: r.report_id, outcome: "conflict", note: "Contains unverified results — not migrated" });
        continue;
      }

      let doc: { path: string; mime: string; size: number; sha256: string } | null = null;
      let docOutcome: Outcome | undefined;
      if (r.file) {
        const bytes = new Uint8Array(await readFile(path.join(opts.legacyDir, "files", `${r.report_id}.${EXT[r.file.mime] ?? "bin"}`)));
        if (sha256(bytes) !== r.file.sha256) throw new Error("Document checksum does not match the legacy record.");
        try {
          doc = await saveDocument(r.patient_id, r.report_id, bytes, r.file.mime);
          docOutcome = "migrated";
        } catch (e) {
          if (!(e instanceof StorageError && e.code === "EXISTS")) throw e;
          // Copied by an earlier partial run: reuse only if identical.
          const rel = `${r.patient_id}/${r.report_id}.${EXT[r.file.mime]}`;
          if (sha256(await readDocument(rel)) !== r.file.sha256) throw new Error("A different file already exists at the target path.");
          doc = { path: rel, mime: r.file.mime, size: bytes.byteLength, sha256: r.file.sha256 };
          docOutcome = "skipped";
        }
      }

      await prisma.$transaction([
        prisma.report.create({
          data: {
            reportId: r.report_id,
            patientId: r.patient_id,
            phcId,
            documentType: r.document_type,
            hospitalOrLab: r.hospital_or_lab,
            doctorName: r.doctor_name,
            reportDate: r.report_date ?? parsePrintedDate(r.report_date_printed),
            reportDatePrinted: r.report_date_printed,
            uploadDate: new Date(r.uploaded_at),
            verifiedAt: new Date(r.verified_at),
            verifiedById: null,
            verifiedByName: r.verified_by,
            legacySource: "local-json",
            documentPath: doc?.path ?? null,
            documentName: r.file?.name ?? null,
            documentMime: doc?.mime ?? null,
            documentSize: doc?.size ?? null,
            documentSha256: doc?.sha256 ?? null,
            submissionId: r.submission_id,
            extractedReportData: json({
              patient: r.printed_patient,
              document: { document_type: r.document_type, hospital_or_lab: r.hospital_or_lab, report_date: r.report_date_printed, doctor_name: r.doctor_name },
              tests: r.tests,
              extraction_notes: r.extraction_notes,
            }),
            createdAt: new Date(r.uploaded_at),
            tests: {
              create: r.tests.map((t, i) => ({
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
              create: {
                kind: "legacy_import",
                nurseId: null,
                nurseName: r.verified_by,
                extractionConfirmed: true, // legacy reports could only be saved after both confirmations
                patientConfirmed: true,
                verifiedAt: new Date(r.verified_at),
              },
            },
          },
        }),
        prisma.auditEvent.create({ data: { action: "legacy.import", entityType: "report", entityId: r.report_id, actorName: "migration script" } }),
      ]);
      summary.reports.push({ id: r.report_id, outcome: "migrated", document: docOutcome });
    } catch (e) {
      summary.reports.push({ id: r.report_id, outcome: "failed", note: (e as Error).message.split("\n")[0] });
    }
  }

  // 4. Verify.
  const pids = data.patients.map((p) => p.patient_id);
  const rids = data.reports.map((r) => r.report_id);
  const [dbPatients, dbReports, dbTests] = await Promise.all([
    prisma.patient.findMany({ where: { patientId: { in: pids } }, select: { patientId: true } }),
    prisma.report.findMany({ where: { reportId: { in: rids } }, select: { reportId: true, patientId: true, documentPath: true, documentSha256: true } }),
    prisma.testResult.count({ where: { reportId: { in: rids } } }),
  ]);
  let documentsOk = 0;
  for (const r of dbReports) {
    if (!r.documentPath) continue;
    try {
      if (sha256(await readDocument(r.documentPath)) === r.documentSha256) documentsOk++;
    } catch {
      /* counted as missing */
    }
  }
  const pset = new Set(dbPatients.map((p) => p.patientId));
  const v = summary.verification;
  v.patientsInDb = dbPatients.length;
  v.reportsInDb = dbReports.length;
  v.testResultsInDb = dbTests;
  v.documentsOk = documentsOk;
  v.relationshipsOk = dbReports.every((r) => pset.has(r.patientId) && data.reports.find((x) => x.report_id === r.reportId)?.patient_id === r.patientId);
  summary.ok =
    v.patientsInDb === summary.found.patients &&
    v.reportsInDb === summary.found.reports &&
    v.testResultsInDb === summary.found.testResults &&
    v.documentsOk === summary.found.documents &&
    v.relationshipsOk &&
    ![...summary.patients, ...summary.reports].some((x) => x.outcome === "failed" || x.outcome === "conflict");
  return summary;
}

export async function legacyStoreExists(dir: string) {
  return stat(path.join(dir, "store.json")).then(() => true, () => false);
}
