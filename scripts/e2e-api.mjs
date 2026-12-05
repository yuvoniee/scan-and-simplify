// End-to-end API check against a RUNNING dev server (npm run dev), synthetic data only.
//   node scripts/e2e-api.mjs test.nurse@example.test [--with-summary]
// Creates a short-lived session for the given LOCAL DEMO nurse directly in the database
// (so no password is needed), then exercises the real HTTP API.
import { DATA_DIR, DB_FILE } from "./data-dir.mjs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

const BASE = "http://localhost:3000";
const email = process.argv[2];
const withSummary = process.argv.includes("--with-summary");
if (!email) throw new Error("usage: node scripts/e2e-api.mjs <nurse email> [--with-summary]");

const db = new Database(DB_FILE);
const user = db.prepare("select id from NurseUser where email = ?").get(email);
if (!user) throw new Error("nurse not found");
const token = randomBytes(32).toString("base64url");
db.prepare("insert into Session (id, userId, createdAt, expiresAt, lastSeenAt) values (?, ?, ?, ?, ?)").run(
  createHash("sha256").update(token).digest("hex"), user.id, new Date().toISOString(), new Date(Date.now() + 3600_000).toISOString(), new Date().toISOString());
const cookie = `sas_session=${token}`;

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`); };
const api = async (method, path, body, opts = {}) => {
  const isForm = body instanceof FormData;
  const res = await fetch(BASE + path, { method, headers: { cookie: opts.cookie ?? cookie, ...(body && !isForm ? { "content-type": "application/json" } : {}) }, body: body ? (isForm ? body : JSON.stringify(body)) : undefined, redirect: "manual", signal: AbortSignal.timeout(opts.timeout ?? 120_000) });
  const ct = res.headers.get("content-type") ?? "";
  return { status: res.status, json: ct.includes("json") ? await res.json() : null, bytes: ct.includes("json") ? null : new Uint8Array(await res.arrayBuffer()), headers: res.headers };
};

try {
  // Auth
  check("forged session rejected", (await api("GET", "/api/patients", null, { cookie: "sas_session=forged" })).status === 401);
  const list = await api("GET", "/api/patients");
  check("signed-in nurse can list patients", list.status === 200 && list.json.ok, `${list.json?.patients?.length} patients`);
  check("migrated patient IDs present", ["P-BMAHJTT7", "P-P55FWZCY", "P-FP0YWYHN", "P-KFPZ48XV", "P-D0DC0965"].every((id) => list.json.patients.some((p) => p.patient_id === id)));

  // Search
  const byName = await api("POST", "/api/patients/search", { query: "kavya" });
  check("search by name", byName.json.results.length >= 2, byName.json.results.map((p) => p.full_name).join(", "));
  const byId = await api("POST", "/api/patients/search", { query: "P-KFPZ48XV" });
  check("search by Patient ID", byId.json.results[0]?.patient_id === "P-KFPZ48XV");

  // Registration + shared phone + duplicate warning + edit
  const tag = randomBytes(3).toString("hex");
  const a = await api("POST", "/api/patients", { full_name: `Synthetic Mother ${tag}`, age_years: 41, gender: "female", phone: "+91 97000 11111" });
  const b = await api("POST", "/api/patients", { full_name: `Arjun Testchild ${tag}`, age_years: 12, gender: "male", phone: "09700011111" });
  check("register patient", a.status === 201 && /^P-/.test(a.json.patient.patient_id));
  check("two patients share one phone", b.status === 201 && b.json.patient.phone === a.json.patient.phone && b.json.patient.patient_id !== a.json.patient.patient_id);
  const dup = await api("POST", "/api/patients", { full_name: `Synthetic Mother ${tag}`, age_years: 41 });
  check("similar name → duplicate warning (409)", dup.status === 409 && dup.json.code === "POSSIBLE_DUPLICATE");
  const badPhone = await api("POST", "/api/patients", { full_name: "Bad Phone Person", age_years: 30, phone: "12345" });
  check("invalid phone rejected", badPhone.status === 400);
  const phoneSearch = await api("POST", "/api/patients/search", { probe: { phone: "9700011111" } });
  check("phone match suggests both family members", phoneSearch.json.suggestions.length === 2);
  const edit = await api("PATCH", `/api/patients/${a.json.patient.patient_id}`, { full_name: `Synthetic Mother ${tag}`, age_years: 41, gender: "female", phone: "9700022222" });
  check("edit phone keeps Patient ID", edit.status === 200 && edit.json.patient.patient_id === a.json.patient.patient_id && edit.json.patient.phone === "9700022222");

  // Real extraction with the local model (synthetic image + unique trailing bytes so it's a new document)
  const png = readFileSync("tests/fixtures/synthetic-sugar.png");
  const unique = Buffer.concat([png, Buffer.from(`synthetic-${tag}`)]);
  const fd = new FormData();
  fd.append("file", new Blob([unique], { type: "image/png" }), "synthetic.png");
  const ex = await api("POST", "/api/extract-report", fd, { timeout: 400_000 });
  check("AI extraction (local Ollama)", ex.status === 200 && ex.json.ok, ex.json?.ok ? `${ex.json.extraction.tests.length} tests in ${Math.round(ex.json.durationMs / 1000)}s` : ex.json?.code);
  const extraction = ex.json?.ok ? ex.json.extraction : { patient: { name: null, age: null, gender: null, phone: null }, document: { document_type: "Synthetic", hospital_or_lab: null, report_date: null, doctor_name: null }, tests: [{ test_name: "Fixture", result: "1", unit: "u", reference_range: "0 - 2", source_text: null, confidence: "uncertain" }], extraction_notes: [] };

  // Unverified link rejected
  const pid = b.json.patient.patient_id;
  const mk = (over) => { const f = new FormData(); f.append("payload", JSON.stringify({ submission_id: randomUUID(), patient_id: pid, extraction_confirmed: true, patient_confirmed: true, extraction, ...over })); f.append("file", new Blob([unique], { type: "image/png" }), "synthetic.png"); return f; };
  const unver = await api("POST", "/api/reports", mk({ patient_confirmed: false }));
  check("unverified report rejected (422)", unver.status === 422 && unver.json.code === "NOT_VERIFIED");
  const uncertain = await api("POST", "/api/reports", mk({ extraction: { ...extraction, tests: extraction.tests.map((t) => ({ ...t, confidence: "uncertain" })) } }));
  check("uncertain rows rejected (422)", uncertain.status === 422);

  // Verified save (nurse marks every row checked)
  const verified = { ...extraction, tests: extraction.tests.map((t) => ({ ...t, confidence: "clear" })) };
  const saved = await api("POST", "/api/reports", mk({ extraction: verified }));
  check("verified report saved", saved.status === 201 && /^R-/.test(saved.json.report_id), saved.json?.report_id);
  const rid = saved.json.report_id;
  const again = await api("POST", "/api/reports", mk({ extraction: verified }));
  check("same document again → duplicate (409)", again.status === 409 && again.json.code === "DUPLICATE_REPORT");

  // Timeline, classification, document
  const prof = await api("GET", `/api/patients/${pid}`);
  const rep = prof.json.reports.find((r) => r.report_id === rid);
  check("patient timeline includes report", !!rep);
  check("classification snapshot stored", !!rep?.classification?.overall, `overall=${rep?.classification?.overall}, thresholds_active=${rep?.classification?.thresholds_active}`);
  check("test values/units preserved", JSON.stringify(rep.tests.map((t) => [t.result, t.unit])) === JSON.stringify(verified.tests.map((t) => [t.result, t.unit])));
  const doc = await api("GET", `/api/reports/${rid}/file`);
  check("original document served to nurse", doc.status === 200 && Buffer.compare(Buffer.from(doc.bytes), unique) === 0 && doc.headers.get("cache-control")?.includes("no-store"));
  check("document blocked without session", (await api("GET", `/api/reports/${rid}/file`, null, { cookie: "" })).status === 401);
  const page = await fetch(`${BASE}/patients/${pid}/reports/${rid}`, { headers: { cookie } });
  check("report page renders", page.status === 200 && (await page.text()).includes("Overall report priority"));

  // Review
  const rev = await api("POST", `/api/reports/${rid}/review`);
  check("review acknowledgement recorded", rev.status === 201 && rev.json.review.reviewed_by_name.length > 0);

  // Summary (slow with the current local model)
  if (withSummary) {
    const t0 = Date.now();
    const gen = await api("POST", `/api/reports/${rid}/summaries`, { language: "en" }, { timeout: 700_000 });
    check("summary draft generated (en)", gen.status === 201 && gen.json.summary.status === "draft", gen.json?.ok ? `${Math.round((Date.now() - t0) / 1000)}s, ${gen.json.summary.warnings.length} warnings` : `${gen.json?.code}`);
    if (gen.json?.ok) {
      const s = gen.json.summary;
      const ed = await api("PATCH", `/api/summaries/${s.summary_id}`, { content: { ...s.content, understanding: s.content.understanding + " Please bring this report to your next visit." } });
      check("summary edit saved", ed.status === 200 && ed.json.summary.edited === true);
      const noConfirm = await api("POST", `/api/summaries/${s.summary_id}/approve`, { content: ed.json.summary.content });
      check("approval requires explicit confirmation", noConfirm.status === 400);
      const ap = await api("POST", `/api/summaries/${s.summary_id}/approve`, { content: ed.json.summary.content, confirm_reviewed: true, acknowledge_warnings: true });
      check("summary approved", ap.status === 200 && ap.json.summary.status === "approved" && !!ap.json.summary.approved_at);
      const after = await api("PATCH", `/api/summaries/${s.summary_id}`, { content: s.content });
      check("approved summary is immutable", after.status >= 400);
      const rv = await api("POST", `/api/summaries/${s.summary_id}/revise`);
      check("revise creates revision 2 draft", rv.status === 201 && rv.json.summary.revision === 2);
      const ls = await api("GET", `/api/reports/${rid}/summaries`);
      check("summary history retrievable", ls.json.summaries.length === 2);
    }
  }
} finally {
  db.prepare("delete from Session where id = ?").run(createHash("sha256").update(token).digest("hex"));
  db.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}
