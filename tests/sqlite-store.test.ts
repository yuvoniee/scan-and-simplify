/**
 * Integration tests against a REAL temporary SQLite database (Prisma + migrations).
 * Synthetic data only. Clinical rules are NON-CLINICAL fixtures.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cp, readFile } from "node:fs/promises";
import path from "node:path";
import { withTempDb } from "./helpers/temp-db";
import { PrismaStore } from "../src/lib/store/prisma-store";
import { createPrismaClient } from "../src/lib/db/client";
import { approveRule, createDraftRule, retireRule, RuleError, type RuleActor } from "../src/lib/clinical/rules-repo";
import { viewReport } from "../src/lib/clinical/view";
import { migrateLegacyJson } from "../src/lib/migration/legacy-json";
import { fixtureRule, fixtureTest } from "./fixtures/nonclinical-rules";
import type { Db } from "../src/lib/db/client";
import { backupsDir } from "../src/lib/data-dir";

const PNG = path.join(process.cwd(), "tests", "fixtures", "synthetic-cbc.png");
const PNG2 = path.join(process.cwd(), "tests", "fixtures", "synthetic-sugar.png");

async function nurse(prisma: Db, role = "nurse", phcId = "demo-phc") {
  const u = await prisma.nurseUser.create({ data: { email: `${randomUUID()}@test.local`, fullName: `Test ${role}`, role, phcId, passwordHash: "scrypt$x" } });
  return { user: u, store: new PrismaStore(prisma, { userId: u.id, fullName: u.fullName, phcId }) };
}
const actor = (u: { id: string; fullName: string; role: string; isActive: boolean }): RuleActor => ({ userId: u.id, fullName: u.fullName, role: u.role, isActive: u.isActive });

function linkInput(patient_id: string, tests: ReturnType<typeof fixtureTest>[], over: Record<string, unknown> = {}) {
  return {
    submission_id: randomUUID(),
    patient_id,
    extraction_confirmed: true as const,
    patient_confirmed: true as const,
    extraction: {
      patient: { name: "Test Patient", age: "40 Y", gender: "F", phone: null },
      document: { document_type: "Fixture panel", hospital_or_lab: "Synthetic Lab", report_date: "20/11/2026", doctor_name: null },
      tests,
      extraction_notes: [],
    },
    ...over,
  } as Parameters<PrismaStore["linkReport"]>[0];
}

test("patients: register, search by name/phone/ID, shared phones, similar names, edit keeps ID", () =>
  withTempDb(async (prisma) => {
    const { store } = await nurse(prisma);
    const mother = await store.createPatient({ full_name: "Kavya Ramesh", age_years: 30, gender: "female", phone: "+91 98765 43210" });
    const father = await store.createPatient({ full_name: "Ramesh Kumar", age_years: 58, gender: "male", phone: "09876543210" });
    assert.notEqual(mother.patient_id, father.patient_id);
    assert.equal(mother.phone, "9876543210");
    assert.equal(father.phone, "9876543210"); // shared phone allowed

    assert.equal((await store.listPatients("98765 43210")).length, 2);
    assert.deepEqual((await store.listPatients("kavya")).map((p) => p.full_name), ["Kavya Ramesh"]);
    assert.equal((await store.listPatients(mother.patient_id.toLowerCase()))[0].patient_id, mother.patient_id);
    const sugg = await store.suggestMatches({ phone: "9876543210" });
    assert.equal(sugg.length, 2);
    assert.ok(sugg.every((s) => s.reasons.includes("same_phone")));

    await assert.rejects(store.createPatient({ full_name: "Kavya Rajesh", age_years: 31 }), (e: { code?: string }) => e.code === "POSSIBLE_DUPLICATE");
    await store.createPatient({ full_name: "Kavya Rajesh", age_years: 31 }, { acknowledgeMatches: true });
    assert.equal((await store.listPatients()).length, 3); // never merged

    await assert.rejects(store.createPatient({ full_name: "Bad Phone", age_years: 20, phone: "12345" }), (e: { code?: string }) => e.code === "VALIDATION");

    const edited = await store.updatePatient(mother.patient_id, { full_name: "Kavya Ramesh", age_years: 30, gender: "female", phone: "9123456780" });
    assert.equal(edited.patient_id, mother.patient_id);
    assert.equal(edited.phone, "9123456780");
    assert.ok((await prisma.auditEvent.count({ where: { action: "patient.update", entityId: mother.patient_id } })) === 1);
  }));

test("reports: verified save with document + classification snapshot; unverified rejected; duplicates blocked; restart persistence", () =>
  withTempDb(async (prisma, dir) => {
    const { store } = await nurse(prisma);
    const p = await store.createPatient({ full_name: "Synthetic Patient", age_years: 40, gender: "female" });
    const png = new Uint8Array(await readFile(PNG));

    // Unverified → rejected, nothing stored.
    await assert.rejects(store.linkReport(linkInput(p.patient_id, [fixtureTest("50", { confidence: "uncertain" })]), null), (e: { code?: string }) => e.code === "NOT_VERIFIED");
    await assert.rejects(store.linkReport(linkInput(p.patient_id, [fixtureTest("50")], { patient_confirmed: false }), null), (e: { code?: string }) => e.code === "NOT_VERIFIED");
    assert.equal(await prisma.report.count(), 0);

    // Wrong declared type → rejected before saving.
    await assert.rejects(store.linkReport(linkInput(p.patient_id, [fixtureTest("50")]), { bytes: png, name: "x.jpg", mime: "image/jpeg" }), (e: { code?: string }) => e.code === "VALIDATION");

    const input = linkInput(p.patient_id, [fixtureTest("75"), fixtureTest("50")]);
    const { report, alreadySaved } = await store.linkReport(input, { bytes: png, name: "synthetic-cbc.png", mime: "image/png" });
    assert.equal(alreadySaved, false);
    assert.equal(report.status, "verified");
    assert.equal(report.report_date, "2026-11-20");
    assert.equal(report.report_date_printed, "20/11/2026");
    assert.equal(report.tests[0].result, "75");
    assert.equal(report.tests[0].unit, "fx/L");
    assert.equal(report.tests[0].reference_range, "30 - 70");
    assert.equal(report.classification?.overall, "yellow"); // no approved rules → printed range only
    assert.equal(report.classification?.thresholds_active, false);
    assert.equal(await prisma.verificationRecord.count({ where: { reportId: report.report_id, kind: "in_app", extractionConfirmed: true, patientConfirmed: true } }), 1);

    // Document stored privately and readable with integrity check.
    const doc = await store.readDocument(report.report_id);
    assert.deepEqual(Buffer.from(doc!.bytes), Buffer.from(png));
    assert.equal(doc!.mime, "image/png");

    // Idempotent per submission; same file under a new submission blocked.
    assert.equal((await store.linkReport(input, { bytes: png, name: "a.png", mime: "image/png" })).alreadySaved, true);
    await assert.rejects(store.linkReport(linkInput(p.patient_id, [fixtureTest("50")]), { bytes: png, name: "a.png", mime: "image/png" }), (e: { code?: string }) => e.code === "DUPLICATE_REPORT");
    assert.equal(await prisma.report.count(), 1);

    // Timeline + "restart": a brand-new client on the same file sees everything.
    const fresh = createPrismaClient(path.join(dir, "test.db"));
    try {
      const again = new PrismaStore(fresh, { userId: "x", fullName: "x", phcId: "demo-phc" });
      const timeline = await again.listReports(p.patient_id);
      assert.equal(timeline.length, 1);
      assert.equal(timeline[0].classification?.overall, "yellow");
      assert.equal((await again.getPatient(p.patient_id))?.report_count, 1);
    } finally {
      await fresh.$disconnect();
    }
  }));

test("clinical rules: nurses can't manage; author can't approve; approved rule drives RED; history preserved after v2", () =>
  withTempDb(async (prisma) => {
    const { user: plain, store } = await nurse(prisma);
    const { user: adminA } = await nurse(prisma, "clinical_admin");
    const { user: adminB } = await nurse(prisma, "clinical_admin");
    const f = fixtureRule(); // NON-CLINICAL fixture values
    const draft = { ...f, effective_from: "2026-01-01" };

    await assert.rejects(createDraftRule(prisma, actor(plain), draft), (e: RuleError) => e.code === "FORBIDDEN");
    await createDraftRule(prisma, actor(adminA), draft);
    await assert.rejects(approveRule(prisma, actor(plain), f.rule_id, 1), (e: RuleError) => e.code === "FORBIDDEN");
    await assert.rejects(approveRule(prisma, actor(adminA), f.rule_id, 1), (e: RuleError) => e.code === "FORBIDDEN");
    await assert.rejects(approveRule(prisma, actor({ ...adminB, isActive: false }), f.rule_id, 1), (e: RuleError) => e.code === "FORBIDDEN");
    await approveRule(prisma, actor(adminB), f.rule_id, 1);
    await assert.rejects(approveRule(prisma, actor(adminB), f.rule_id, 1), (e: RuleError) => e.code === "STATE");
    assert.deepEqual((await prisma.clinicalRuleEvent.findMany({ orderBy: { id: "asc" } })).map((e) => e.action), ["created", "approved"]);

    const p = await store.createPatient({ full_name: "Synthetic Patient", age_years: 40, gender: "female" });
    const { report } = await store.linkReport(linkInput(p.patient_id, [fixtureTest("95"), fixtureTest("50")]), null);
    assert.equal(report.classification?.overall, "red");
    assert.deepEqual(report.classification?.ruleset, [`${f.rule_id}@1`]);

    // New version approved, old retired → the saved report's snapshot is unchanged.
    await createDraftRule(prisma, actor(adminA), { ...draft, version: 2, critical_high: 99, urgent_high: 98 });
    await approveRule(prisma, actor(adminB), f.rule_id, 2);
    await retireRule(prisma, actor(adminA), f.rule_id, 1);
    const rules = await store.getApprovedRules();
    assert.deepEqual(rules.map((r) => r.version), [2]);
    const view = viewReport((await store.getReport(report.report_id))!, p, rules);
    assert.equal(view.source, "snapshot");
    assert.equal(view.classification.overall, "red");

    // Review acknowledgement recorded; urgency unchanged.
    assert.equal(view.needsReview, true);
    const rev = await store.acknowledgeReview(report.report_id);
    assert.equal(rev.severity_at_review, "red");
    const after = viewReport((await store.getReport(report.report_id))!, p, rules);
    assert.equal(after.needsReview, false);
    assert.equal(after.classification.overall, "red");
  }));

test("summaries: draft → edit → approve (immutable) → revise; history kept; other PHC cannot see", () =>
  withTempDb(async (prisma) => {
    const { store } = await nurse(prisma);
    const { store: otherPhc } = await nurse(prisma, "nurse", "other-phc");
    const p = await store.createPatient({ full_name: "Synthetic Patient", age_years: 40 });
    const { report } = await store.linkReport(linkInput(p.patient_id, [fixtureTest("75")]), null);
    const content = { overview: "A fixture report.", findings: "Fixture Analyte is 75 fx/L.", attention: "Fixture Analyte is outside the printed range.", normal: "None.", understanding: "Discuss with a health worker." };
    const facts = { patient_name: null, report_type: "Fixture panel", hospital_or_lab: null, report_date: null, overall: "yellow" as const, results: [], missing: [], classification_at: new Date().toISOString() };

    const d = await store.createSummaryDraft({ report_id: report.report_id, patient_id: p.patient_id, language: "hi", content, facts, model: "test-model", generated_at: new Date().toISOString() });
    assert.equal(d.status, "draft");
    assert.equal(d.revision, 1);
    const e = await store.updateSummaryDraft(d.summary_id, { ...content, normal: "No normal results." });
    assert.equal(e.edited, true);
    const a = await store.approveSummary(d.summary_id, e.content);
    assert.equal(a.status, "approved");
    assert.equal(a.approved_by_name, "Test nurse");
    assert.ok(a.approved_at);
    await assert.rejects(store.updateSummaryDraft(d.summary_id, content), (err: { code?: string }) => err.code === "VALIDATION");
    await assert.rejects(store.approveSummary(d.summary_id, content), (err: { code?: string }) => err.code === "VALIDATION");

    const r2 = await store.createSummaryDraft({ report_id: report.report_id, patient_id: p.patient_id, language: "hi", content: a.content, facts, model: a.model, generated_at: a.generated_at }, "revised");
    assert.equal(r2.revision, 2);
    const all = await store.listSummaries(report.report_id);
    assert.deepEqual(all.map((s) => [s.revision, s.status]), [[2, "draft"], [1, "approved"]]);
    assert.deepEqual((await prisma.summaryApprovalEvent.findMany({ where: { summaryId: d.summary_id }, orderBy: { at: "asc" } })).map((x) => x.action), ["generated", "edited", "approved"]);

    // Access control: a nurse from another PHC sees nothing.
    assert.equal(await otherPhc.getReport(report.report_id), null);
    assert.deepEqual(await otherPhc.listSummaries(report.report_id), []);
    assert.equal(await otherPhc.getSummary(d.summary_id), null);
    assert.equal(await otherPhc.readDocument(report.report_id), null);
    await assert.rejects(otherPhc.createSummaryDraft({ report_id: report.report_id, patient_id: p.patient_id, language: "en", content, facts, model: "m", generated_at: new Date().toISOString() }), (err: { code?: string }) => err.code === "NOT_FOUND");
  }));

test("WhatsApp audit table accepts audit rows (sharing feature itself is not implemented)", () =>
  withTempDb(async (prisma) => {
    const { user, store } = await nurse(prisma);
    const p = await store.createPatient({ full_name: "Synthetic Patient", age_years: 40 });
    const { report } = await store.linkReport(linkInput(p.patient_id, [fixtureTest("50")]), null);
    const s = await store.createSummaryDraft({ report_id: report.report_id, patient_id: p.patient_id, language: "en", content: { overview: "a", findings: "b", attention: "c", normal: "d", understanding: "e" }, facts: { patient_name: null, report_type: null, hospital_or_lab: null, report_date: null, overall: "green", results: [], missing: [], classification_at: new Date().toISOString() }, model: "m", generated_at: new Date().toISOString() });
    await prisma.whatsAppShareAudit.create({ data: { summaryId: s.summary_id, patientId: p.patient_id, sharedById: user.id, phoneMasked: "98xxxxxx10", status: "prepared" } });
    assert.equal(await prisma.whatsAppShareAudit.count({ where: { patientId: p.patient_id } }), 1);
  }));

test("legacy JSON migration preserves IDs, values and documents and is idempotent", () =>
  withTempDb(async (prisma, dir) => {
    // Use a copy of the backed-up synthetic legacy store.
    const legacyDir = path.join(dir, "legacy");
    const backups = backupsDir();
    const { readdir } = await import("node:fs/promises");
    const pre = (await readdir(backups)).filter((d) => d.startsWith("pre-sqlite-")).sort().at(-1);
    if (!pre) return; // no legacy backup on this machine
    await cp(path.join(backups, pre, "data"), legacyDir, { recursive: true });

    const s1 = await migrateLegacyJson(prisma, { legacyDir, backupRoot: null });
    assert.equal(s1.ok, true);
    assert.ok(s1.patients.every((x) => x.outcome === "migrated"));
    const legacy = JSON.parse(await readFile(path.join(legacyDir, "store.json"), "utf8"));
    for (const r of legacy.reports) {
      const row = await prisma.report.findUnique({ where: { reportId: r.report_id }, include: { tests: { orderBy: { position: "asc" } }, verifications: true } });
      assert.equal(row?.patientId, r.patient_id);
      assert.equal(row?.uploadDate.toISOString(), new Date(r.uploaded_at).toISOString());
      assert.deepEqual(row?.tests.map((t) => [t.testName, t.result, t.unit, t.referenceRange]), r.tests.map((t: Record<string, string>) => [t.test_name, t.result, t.unit, t.reference_range]));
      assert.equal(row?.verifications[0].kind, "legacy_import");
    }
    const s2 = await migrateLegacyJson(prisma, { legacyDir, backupRoot: null });
    assert.equal(s2.ok, true);
    assert.ok([...s2.patients, ...s2.reports].every((x) => x.outcome === "skipped"));
    assert.equal(await prisma.patient.count(), legacy.patients.length);
  }));

test("second synthetic fixture file exists for manual tests", async () => {
  assert.ok((await readFile(PNG2)).length > 1000);
});
