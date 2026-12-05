/** Patient deletion — real temporary SQLite DB + real document files. Synthetic data only. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { withTempDb } from "./helpers/temp-db";
import { defaultFileOps, PrismaStore } from "../src/lib/store/prisma-store";
import { fixtureTest } from "./fixtures/nonclinical-rules";
import type { Db } from "../src/lib/db/client";

const PNG = path.join(process.cwd(), "tests", "fixtures", "synthetic-cbc.png");

async function setup(prisma: Db, phcId = "demo-phc") {
  const u = await prisma.nurseUser.create({ data: { id: randomUUID(), email: `${randomUUID()}@test.local`, fullName: "Test Nurse", phcId } });
  return { user: u, store: new PrismaStore(prisma, { userId: u.id, fullName: u.fullName, phcId }) };
}
const link = (patient_id: string) =>
  ({
    submission_id: randomUUID(),
    patient_id,
    extraction_confirmed: true as const,
    patient_confirmed: true as const,
    extraction: {
      patient: { name: null, age: null, gender: null, phone: null },
      document: { document_type: "Fixture panel", hospital_or_lab: "Synthetic Lab", report_date: "20/11/2026", doctor_name: null },
      tests: [fixtureTest("75"), fixtureTest("50")],
      extraction_notes: [],
    },
  }) as Parameters<PrismaStore["linkReport"]>[0];

/** A unique PNG per call (valid PNG bytes + trailing marker) so duplicate-document checks don't trigger. */
async function png(tag: string) {
  return { bytes: new Uint8Array(Buffer.concat([await readFile(PNG), Buffer.from(tag)])), name: `${tag}.png`, mime: "image/png" };
}

/** Patient with 2 reports + documents + review + summary (+ approval events) + WhatsApp audit row. */
async function fullPatient(prisma: Db, store: PrismaStore, userId: string, name: string) {
  const p = await store.createPatient({ full_name: name, age_years: 40 }, { acknowledgeMatches: true });
  const r1 = (await store.linkReport(link(p.patient_id), await png(`${name}-1`))).report;
  const r2 = (await store.linkReport(link(p.patient_id), await png(`${name}-2`))).report;
  await store.acknowledgeReview(r1.report_id);
  const facts = { patient_name: name, report_type: null, hospital_or_lab: null, report_date: null, overall: "yellow" as const, results: [], missing: [], classification_at: new Date().toISOString() };
  const s = await store.createSummaryDraft({ report_id: r1.report_id, patient_id: p.patient_id, language: "en", content: { overview: "a", findings: "b", attention: "c", normal: "d", understanding: "e" }, facts, model: "template:en-v1", generated_at: new Date().toISOString() });
  await store.approveSummary(s.summary_id, s.content);
  await prisma.whatsAppShareAudit.create({ data: { summaryId: s.summary_id, patientId: p.patient_id, sharedById: userId, phoneMasked: "98xxxxxx10", status: "prepared" } });
  return { p, r1, r2 };
}

async function countFor(prisma: Db, patientId: string, reportIds: string[]) {
  const [patients, reports, tests, verifications, classifications, results, reviews, summaries, events, shares] = await Promise.all([
    prisma.patient.count({ where: { patientId } }),
    prisma.report.count({ where: { patientId } }),
    prisma.testResult.count({ where: { reportId: { in: reportIds } } }),
    prisma.verificationRecord.count({ where: { reportId: { in: reportIds } } }),
    prisma.reportClassification.count({ where: { reportId: { in: reportIds } } }),
    prisma.resultClassification.count({ where: { classification: { reportId: { in: reportIds } } } }),
    prisma.reportReview.count({ where: { reportId: { in: reportIds } } }),
    prisma.reportSummary.count({ where: { patientId } }),
    prisma.summaryApprovalEvent.count({ where: { summary: { patientId } } }),
    prisma.whatsAppShareAudit.count({ where: { patientId } }),
  ]);
  return { patients, reports, tests, verifications, classifications, results, reviews, summaries, events, shares };
}
const documentsRoot = () => process.env.DOCUMENTS_DIR!;
const docFile = (rel: string) => path.join(documentsRoot(), rel);
const filesUnder = async (d: string): Promise<string[]> => (existsSync(d) ? (await readdir(d, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name) : []);

test("deletes the patient, all reports, results, history and documents — and nothing of another patient", () =>
  withTempDb(async (prisma) => {
    const { user, store } = await setup(prisma);
    const a = await fullPatient(prisma, store, user.id, "Synthetic Delete Me");
    const b = await fullPatient(prisma, store, user.id, "Synthetic Keep Me");
    const aIds = [a.r1.report_id, a.r2.report_id];
    const aDocs = [`${a.p.patient_id}/${a.r1.report_id}.png`, `${a.p.patient_id}/${a.r2.report_id}.png`];
    const before = await countFor(prisma, a.p.patient_id, aIds);
    assert.deepEqual(before, { patients: 1, reports: 2, tests: 4, verifications: 2, classifications: 2, results: 4, reviews: 1, summaries: 1, events: 2, shares: 1 });
    assert.ok(aDocs.every((d) => existsSync(docFile(d))));

    const r = await store.deletePatient(a.p.patient_id);
    assert.deepEqual(r, { patient_id: a.p.patient_id, reports: 2, test_results: 4, summaries: 1, documents_deleted: 2, documents_missing: 0, cleanup_complete: true });

    assert.deepEqual(await countFor(prisma, a.p.patient_id, aIds), { patients: 0, reports: 0, tests: 0, verifications: 0, classifications: 0, results: 0, reviews: 0, summaries: 0, events: 0, shares: 0 });
    assert.ok(aDocs.every((d) => !existsSync(docFile(d))), "documents removed");
    assert.deepEqual(await filesUnder(path.join(documentsRoot(), a.p.patient_id)), [], "patient folder empty");
    assert.deepEqual(await filesUnder(path.join(documentsRoot(), "trash")), [], "trash emptied");

    // Other patient untouched (records + readable documents).
    const bAfter = await countFor(prisma, b.p.patient_id, [b.r1.report_id, b.r2.report_id]);
    assert.equal(bAfter.reports, 2);
    assert.equal(bAfter.tests, 4);
    assert.ok(await store.readDocument(b.r1.report_id));

    // List refresh: deleted patient gone, other still there.
    const list = await store.listPatients();
    assert.ok(!list.some((p) => p.patient_id === a.p.patient_id));
    assert.ok(list.some((p) => p.patient_id === b.p.patient_id));
    assert.equal(await store.getPatient(a.p.patient_id), null);

    // Audited (counts only).
    const audit = await prisma.auditEvent.findFirst({ where: { action: "patient.delete", entityId: a.p.patient_id } });
    assert.deepEqual(audit?.details, { reports: 2, tests: 4, summaries: 1, documents: 2 });
  }));

test("nonexistent patient, repeated (double-click) delete, and other-PHC nurse → NOT_FOUND, nothing deleted", () =>
  withTempDb(async (prisma) => {
    const { user, store } = await setup(prisma);
    const { store: otherPhc } = await setup(prisma, "other-phc");
    const a = await fullPatient(prisma, store, user.id, "Synthetic Patient");
    await assert.rejects(store.deletePatient("P-ZZZZZZZZ"), (e: { code?: string }) => e.code === "NOT_FOUND");
    await assert.rejects(otherPhc.deletePatient(a.p.patient_id), (e: { code?: string }) => e.code === "NOT_FOUND");
    assert.equal((await countFor(prisma, a.p.patient_id, [a.r1.report_id])).reports, 2);
    assert.ok(existsSync(docFile(`${a.p.patient_id}/${a.r1.report_id}.png`)));
    await store.deletePatient(a.p.patient_id);
    await assert.rejects(store.deletePatient(a.p.patient_id), (e: { code?: string }) => e.code === "NOT_FOUND");
  }));

test("database failure → documents restored, all records intact, error reported", () =>
  withTempDb(async (prisma) => {
    const { user, store } = await setup(prisma);
    const a = await fullPatient(prisma, store, user.id, "Synthetic Patient");
    const failing = new Proxy(prisma, {
      get(t, k, r) {
        if (k === "$transaction") return async () => { throw Object.assign(new Error("SQLITE_BUSY: database is locked"), {}); };
        return Reflect.get(t, k, r);
      },
    }) as Db;
    const s = new PrismaStore(failing, { userId: user.id, fullName: "Test Nurse", phcId: "demo-phc" });
    await assert.rejects(s.deletePatient(a.p.patient_id), (e: { code?: string }) => e.code === "DB_UNAVAILABLE");
    const after = await countFor(prisma, a.p.patient_id, [a.r1.report_id, a.r2.report_id]);
    assert.equal(after.patients, 1);
    assert.equal(after.reports, 2);
    assert.ok(existsSync(docFile(`${a.p.patient_id}/${a.r1.report_id}.png`)), "file put back");
    assert.ok(existsSync(docFile(`${a.p.patient_id}/${a.r2.report_id}.png`)), "file put back");
    assert.ok(await store.readDocument(a.r1.report_id), "still readable with integrity check");
  }));

test("file staging failure → nothing deleted", () =>
  withTempDb(async (prisma) => {
    const { user, store } = await setup(prisma);
    const a = await fullPatient(prisma, store, user.id, "Synthetic Patient");
    const s = new PrismaStore(prisma, { userId: user.id, fullName: "Test Nurse", phcId: "demo-phc" }, { ...defaultFileOps, stage: async () => { throw new Error("EPERM: operation not permitted"); } });
    await assert.rejects(s.deletePatient(a.p.patient_id), (e: { code?: string }) => e.code === "STORAGE_FAILED");
    assert.equal((await countFor(prisma, a.p.patient_id, [a.r1.report_id])).reports, 2);
    assert.ok(existsSync(docFile(`${a.p.patient_id}/${a.r1.report_id}.png`)));
  }));

test("trash cleanup failure → records deleted, reported as incomplete cleanup (not hidden)", () =>
  withTempDb(async (prisma) => {
    const { user, store } = await setup(prisma);
    const a = await fullPatient(prisma, store, user.id, "Synthetic Patient");
    const s = new PrismaStore(prisma, { userId: user.id, fullName: "Test Nurse", phcId: "demo-phc" }, { ...defaultFileOps, purge: async () => false });
    const r = await s.deletePatient(a.p.patient_id);
    assert.equal(r.cleanup_complete, false);
    assert.equal((await countFor(prisma, a.p.patient_id, [a.r1.report_id])).patients, 0);
    assert.ok(!existsSync(docFile(`${a.p.patient_id}/${a.r1.report_id}.png`)), "original path no longer has the file");
  }));

test("missing document file on disk → deletion still succeeds and reports it", () =>
  withTempDb(async (prisma) => {
    const { user, store } = await setup(prisma);
    const a = await fullPatient(prisma, store, user.id, "Synthetic Patient");
    await unlink(docFile(`${a.p.patient_id}/${a.r1.report_id}.png`));
    const r = await store.deletePatient(a.p.patient_id);
    assert.equal(r.documents_deleted, 1);
    assert.equal(r.documents_missing, 1);
    assert.equal((await countFor(prisma, a.p.patient_id, [a.r1.report_id])).patients, 0);
  }));

test("refuses to touch a document path that belongs to another patient", () =>
  withTempDb(async (prisma) => {
    const { user, store } = await setup(prisma);
    const a = await fullPatient(prisma, store, user.id, "Synthetic A");
    const b = await fullPatient(prisma, store, user.id, "Synthetic B");
    // Even if asked directly, staging refuses a path in another patient's folder.
    await assert.rejects(defaultFileOps.stage(a.p.patient_id, [`${b.p.patient_id}/${b.r1.report_id}.png`]), /belong|Invalid/);
    assert.ok(existsSync(docFile(`${b.p.patient_id}/${b.r1.report_id}.png`)), "B's document untouched");
  }));
