/** WhatsApp click-to-chat sharing — synthetic data only. Real temp SQLite DB + fake MyMemory. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { buildShareMessage, buildWhatsAppUrl, maskWhatsAppNumber, normalizeWhatsAppNumber } from "../src/lib/whatsapp/message";
import { withTempDb } from "./helpers/temp-db";
import { PrismaStore } from "../src/lib/store/prisma-store";
import { buildFacts } from "../src/lib/summary/facts";
import { buildTemplateSummary } from "../src/lib/summary/template";
import { classifyReport } from "../src/lib/clinical/engine";
import type { Db } from "../src/lib/db/client";
import type { VerifiedReport } from "../src/lib/patients/types";

test("valid Indian numbers (+91 default) and international numbers", () => {
  for (const v of ["98765 43210", "+91 98765 43210", "+91-98765-43210", "09876543210", "919876543210", "0091 9876543210"]) {
    const r = normalizeWhatsAppNumber(v);
    assert.ok(r.ok, v);
    if (r.ok) {
      assert.equal(r.digits, "919876543210", v);
      assert.equal(r.display, "+91 98765 43210");
    }
  }
  const uk = normalizeWhatsAppNumber("+44 7911 123456");
  assert.ok(uk.ok && uk.digits === "447911123456");
  assert.equal(maskWhatsAppNumber("919876543210"), "+91xxxxxx3210");
});

test("invalid numbers are rejected with a message", () => {
  for (const v of ["", "12345", "5876543210", "+91 58765 43210", "+91 98765", "98765abcde", "+0 123456789", "+1234567", "+1234567890123456"]) {
    const r = normalizeWhatsAppNumber(v);
    assert.equal(r.ok, false, v);
    if (!r.ok) assert.ok(r.error.length > 5);
  }
});

const tests: VerifiedReport["tests"] = [
  { test_name: "Haemoglobin", result: "11.2", unit: "g/dL", reference_range: "12.0 - 15.5", source_text: null, confidence: "clear" },
  { test_name: "MCV", result: "86", unit: "fL", reference_range: "80 - 100", source_text: null, confidence: "clear" },
];
const rep = {
  report_id: "R-AAAAAAA1", patient_id: "P-AAAAAAA1", status: "verified", report_date_printed: "21/11/2026", report_date: "2026-11-21",
  uploaded_at: "", verified_at: "", verified_by: "", document_type: "COMPLETE BLOOD COUNT", hospital_or_lab: "SUNRISE CLINICAL DIAGNOSTICS, 45 Green Park Road",
  doctor_name: "Dr. Rahul Mehta", printed_patient: { name: null, age: null, gender: null, phone: "+91 98765 43210" }, tests, extraction_notes: [], file: null,
  submission_id: "x", classification: null, classification_id: null, reviews: [],
} satisfies VerifiedReport;
const facts = buildFacts(rep, classifyReport(tests, { age_years: 29, sex: "female" }, [], { reportVerified: true }), "Ananya Sharma");

test("English message: required greeting, results, note — and no unnecessary sensitive details", () => {
  const msg = buildShareMessage({ patientName: "Ananya Sharma", language: "en", content: buildTemplateSummary(facts), facts });
  assert.match(msg, /^Hello Ananya Sharma,\nYour medical report has been reviewed by the healthcare staff\.\nYour patient-friendly report summary is ready\./);
  assert.match(msg, /Please contact your healthcare provider if you have questions\.\nThank you\.$/);
  assert.match(msg, /• Haemoglobin: 11\.2 g\/dL \(12\.0 - 15\.5\) — Outside the range printed on the report/);
  assert.match(msg, /• MCV: 86 fL \(80 - 100\) — Within the range printed on the report/);
  assert.match(msg, /not a diagnosis/);
  for (const secret of ["P-AAAAAAA1", "98765", "Green Park", "Rahul Mehta", "R-AAAAAAA1"]) assert.ok(!msg.includes(secret), `must not include ${secret}`);
});

test("URL encoding round-trips exactly (newlines, &, #, +, ?, Kannada)", () => {
  const tricky = "Line 1\nA & B # C + D ? E = F / G %\nಕನ್ನಡ ಪಠ್ಯ हिन्दी\n*bold* _italic_";
  const url = buildWhatsAppUrl("919876543210", tricky);
  assert.ok(url.startsWith("https://wa.me/919876543210?text="));
  const u = new URL(url);
  assert.equal(u.hostname, "wa.me");
  assert.equal(u.pathname, "/919876543210");
  assert.equal(u.searchParams.get("text"), tricky);
  assert.ok(!/[\s&#+]/.test(url.split("?text=")[1]), "special characters are percent-encoded");
  assert.throws(() => buildWhatsAppUrl("+91 98765", "x"));
});

// ---------------------------------------------------------------- service (temp DB)
let server: http.Server;
let mmMode: "ok" | "fail" = "ok";
let share: typeof import("../src/lib/whatsapp/share");
before(async () => {
  server = http.createServer((req, res) => {
    const q = new URL(req.url!, "http://x").searchParams.get("q") ?? "";
    res.writeHead(mmMode === "ok" ? 200 : 500, { "content-type": "application/json" });
    res.end(JSON.stringify(mmMode === "ok" ? { responseStatus: 200, responseData: { translatedText: `ಕನ್ನಡ ${q}` } } : { responseStatus: 500 }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  process.env.MYMEMORY_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/get`;
  share = await import("../src/lib/whatsapp/share");
});
after(() => server.close());

async function seed(prisma: Db, approve: boolean) {
  const u = await prisma.nurseUser.create({ data: { email: `${randomUUID()}@t.local`, fullName: "Test Nurse", passwordHash: "scrypt$x" } });
  const store = new PrismaStore(prisma, { userId: u.id, fullName: u.fullName, phcId: "demo-phc" });
  const p = await store.createPatient({ full_name: "Ananya Sharma", age_years: 29, gender: "female", phone: "9876543210" });
  const { report } = await store.linkReport(
    { submission_id: randomUUID(), patient_id: p.patient_id, extraction_confirmed: true, patient_confirmed: true, extraction: { patient: { name: null, age: null, gender: null, phone: null }, document: { document_type: "COMPLETE BLOOD COUNT", hospital_or_lab: "SUNRISE CLINICAL DIAGNOSTICS", report_date: "21/11/2026", doctor_name: null }, tests, extraction_notes: [] } },
    null
  );
  const f = buildFacts(report, report.classification!, p.full_name);
  const s = await store.createSummaryDraft({ report_id: report.report_id, patient_id: p.patient_id, language: "en", content: buildTemplateSummary(f), facts: f, model: "template:en-v1", generated_at: new Date().toISOString() });
  if (approve) await store.approveSummary(s.summary_id, s.content);
  return { store, s, p };
}
const ok = { phone: "+91 98765 43210", number_confirmed: true, consent: true };
const code = (e: unknown) => (e as { code?: string }).code;

test("unapproved summary cannot be shared (preview or link)", () =>
  withTempDb(async (prisma) => {
    const { store, s } = await seed(prisma, false);
    await assert.rejects(share.prepareWhatsAppShare(store, s.summary_id, { language: "en", dry_run: true }), (e) => code(e) === "NOT_APPROVED");
    await assert.rejects(share.prepareWhatsAppShare(store, s.summary_id, { language: "en", ...ok }), (e) => code(e) === "NOT_APPROVED");
    assert.equal(await prisma.whatsAppShareAudit.count(), 0);
  }));

test("missing consent / unconfirmed number / invalid number are rejected; nothing audited", () =>
  withTempDb(async (prisma) => {
    const { store, s } = await seed(prisma, true);
    await assert.rejects(share.prepareWhatsAppShare(store, s.summary_id, { language: "en", ...ok, consent: false }), (e) => code(e) === "CONSENT_REQUIRED");
    await assert.rejects(share.prepareWhatsAppShare(store, s.summary_id, { language: "en", ...ok, number_confirmed: false }), (e) => code(e) === "CONSENT_REQUIRED");
    await assert.rejects(share.prepareWhatsAppShare(store, s.summary_id, { language: "en", ...ok, phone: "12345" }), (e) => code(e) === "VALIDATION");
    await assert.rejects(share.prepareWhatsAppShare(store, s.summary_id, { language: "kn", ...ok }), (e) => code(e) === "CONSENT_REQUIRED"); // translation not reviewed
    assert.equal(await prisma.whatsAppShareAudit.count(), 0);
  }));

test("English: preview has no side effects; share returns correct wa.me URL and audits a MASKED number only", () =>
  withTempDb(async (prisma) => {
    const { store, s, p } = await seed(prisma, true);
    const pv = await share.prepareWhatsAppShare(store, s.summary_id, { language: "en", dry_run: true });
    assert.ok("patient_name" in pv && pv.patient_name === "Ananya Sharma");
    assert.equal(pv.registered_phone, "9876543210"); // offered, never auto-used
    assert.equal(await prisma.whatsAppShareAudit.count(), 0);

    const r = await share.prepareWhatsAppShare(store, s.summary_id, { language: "en", ...ok });
    assert.ok("url" in r);
    const u = new URL(r.url!);
    assert.equal(u.origin + u.pathname, "https://wa.me/919876543210");
    assert.equal(u.searchParams.get("text"), r.message);
    assert.match(r.message, /^Hello Ananya Sharma,/);
    const audit = await prisma.whatsAppShareAudit.findFirst();
    assert.equal(audit?.phoneMasked, "+91xxxxxx3210");
    assert.equal(audit?.status, "prepared");
    assert.equal(audit?.patientId, p.patient_id);
    const ev = await prisma.auditEvent.findFirst({ where: { action: "summary.share_whatsapp" } });
    assert.deepEqual(ev?.details, { language: "en", phone: "+91xxxxxx3210" });
    assert.ok(!JSON.stringify(ev).includes("9876543210") && !JSON.stringify(ev).includes("Haemoglobin"), "no full number / content in audit");
  }));

test("Kannada/Hindi: machine translation of the APPROVED summary; values unchanged; translation failure → clear error", () =>
  withTempDb(async (prisma) => {
    const { store, s } = await seed(prisma, true);
    mmMode = "ok";
    const r = await share.prepareWhatsAppShare(store, s.summary_id, { language: "kn", ...ok, translation_reviewed: true });
    assert.ok("url" in r && r.machine_translated);
    assert.match(r.message, /ಕನ್ನಡ/);
    assert.match(r.message, /11\.2 g\/dL \(12\.0 - 15\.5\)/);
    assert.equal(new URL(r.url!).searchParams.get("text"), r.message);
    const hi = await share.prepareWhatsAppShare(store, s.summary_id, { language: "hi", dry_run: true });
    assert.match(hi.message, /रिपोर्ट में दी गई सीमा/); // fixed Hindi status labels
    mmMode = "fail";
    const { clearTranslationCache } = await import("../src/lib/translation/mymemory");
    clearTranslationCache();
    await assert.rejects(share.prepareWhatsAppShare(store, s.summary_id, { language: "hi", dry_run: true }), (e) => (e as Error).name === "TranslationError");
    mmMode = "ok";
  }));

test("missing summary and other-PHC nurse → NOT_FOUND", () =>
  withTempDb(async (prisma) => {
    const { store, s } = await seed(prisma, true);
    await assert.rejects(share.prepareWhatsAppShare(store, randomUUID(), { language: "en", dry_run: true }), (e) => code(e) === "NOT_FOUND");
    const other = new PrismaStore(prisma, { userId: "x", fullName: "x", phcId: "other-phc" });
    await assert.rejects(share.prepareWhatsAppShare(other, s.summary_id, { language: "en", ...ok }), (e) => code(e) === "NOT_FOUND");
  }));
