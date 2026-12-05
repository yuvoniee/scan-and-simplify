// Live delete-patient check against a RUNNING dev server (creates its own SYNTHETIC patient).
//   node scripts/e2e-delete.mjs <nurse email>
import { DATA_DIR, DB_FILE } from "./data-dir.mjs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import Database from "better-sqlite3";

const BASE = "http://localhost:3000";
const db = new Database(DB_FILE);
const user = db.prepare("select id from NurseUser where email = ?").get(process.argv[2]);
const token = randomBytes(32).toString("base64url");
const sid = createHash("sha256").update(token).digest("hex");
db.prepare("insert into Session (id, userId, createdAt, expiresAt, lastSeenAt) values (?, ?, ?, ?, ?)").run(sid, user.id, new Date().toISOString(), new Date(Date.now() + 3600_000).toISOString(), new Date().toISOString());
const cookie = `sas_session=${token}`;
let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + x : ""}`); };
const api = async (method, path, body, opts = {}) => {
  const isForm = body instanceof FormData;
  const r = await fetch(BASE + path, { method, redirect: "manual", headers: { ...(opts.noAuth ? {} : { cookie }), ...(body && !isForm ? { "content-type": "application/json" } : {}) }, body: body ? (isForm ? body : JSON.stringify(body)) : undefined });
  const ct = r.headers.get("content-type") ?? "";
  return { status: r.status, json: ct.includes("json") ? await r.json() : null, text: ct.includes("json") ? null : await r.text() };
};
try {
  const tag = randomBytes(3).toString("hex");
  const p = (await api("POST", "/api/patients", { full_name: `Deletable Synthetic ${tag}`, age_years: 33, acknowledge_matches: true })).json.patient;
  const fd = new FormData();
  fd.append("payload", JSON.stringify({ submission_id: randomUUID(), patient_id: p.patient_id, extraction_confirmed: true, patient_confirmed: true, extraction: { patient: { name: null, age: null, gender: null, phone: null }, document: { document_type: "Synthetic", hospital_or_lab: null, report_date: null, doctor_name: null }, tests: [{ test_name: "Haemoglobin", result: "11.2", unit: "g/dL", reference_range: "12.0 - 15.5", source_text: null, confidence: "clear" }], extraction_notes: [] } }));
  fd.append("file", new Blob([Buffer.concat([readFileSync("tests/fixtures/synthetic-cbc-ananya.png"), Buffer.from(tag)])], { type: "image/png" }), "synthetic.png");
  const rep = await api("POST", "/api/reports", fd);
  const file = `${DATA_DIR}/documents/${p.patient_id}/${rep.json.report_id}.png`;
  check("setup: synthetic patient + report + document", rep.status === 201 && existsSync(file), p.patient_id);

  check("unauthenticated DELETE rejected (401)", (await api("DELETE", `/api/patients/${p.patient_id}`, { confirm_patient_id: p.patient_id }, { noAuth: true })).status === 401);
  check("forged session rejected", (await fetch(`${BASE}/api/patients/${p.patient_id}`, { method: "DELETE", headers: { cookie: "sas_session=forged", "content-type": "application/json" }, body: JSON.stringify({ confirm_patient_id: p.patient_id }) })).status === 401);
  check("missing confirmation rejected (400)", (await api("DELETE", `/api/patients/${p.patient_id}`, {})).status === 400);
  check("wrong confirmation rejected (400)", (await api("DELETE", `/api/patients/${p.patient_id}`, { confirm_patient_id: "P-KFPZ48XV" })).status === 400);
  check("path-like ID rejected (400)", (await api("DELETE", `/api/patients/..%2F..%2Fstore.json`, { confirm_patient_id: "../../store.json" })).status === 400);
  check("nonexistent patient → 404", (await api("DELETE", `/api/patients/P-ZZZZZZZZ`, { confirm_patient_id: "P-ZZZZZZZZ" })).status === 404);
  check("still exists after rejected attempts", (await api("GET", `/api/patients/${p.patient_id}`)).status === 200 && existsSync(file));

  const del = await api("DELETE", `/api/patients/${p.patient_id}`, { confirm_patient_id: p.patient_id });
  check("delete succeeds", del.status === 200 && del.json.ok, JSON.stringify(del.json.result));
  check("second (double-click) delete → 404, no false success", (await api("DELETE", `/api/patients/${p.patient_id}`, { confirm_patient_id: p.patient_id })).status === 404);
  check("profile API → 404", (await api("GET", `/api/patients/${p.patient_id}`)).status === 404);
  check("report document file removed", !existsSync(file));
  check("report document no longer served", (await api("GET", `/api/reports/${rep.json.report_id}/file`)).status === 404);
  const list = (await api("GET", "/api/patients")).json.patients;
  check("patient list refreshed (deleted patient absent)", !list.some((x) => x.patient_id === p.patient_id), `${list.length} patients`);
  check("migrated synthetic patients untouched", ["P-KFPZ48XV", "P-D0DC0965"].every((id) => list.some((x) => x.patient_id === id)));
  const page = await api("GET", `/patients?deleted=${p.patient_id}`);
  check("patient register shows deletion notice", page.status === 200 && page.text.includes("were permanently deleted"));
} finally {
  db.prepare("delete from Session where id = ?").run(sid);
  db.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}
