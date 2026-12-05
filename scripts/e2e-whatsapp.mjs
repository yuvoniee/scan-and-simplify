// Live WhatsApp-share check against a RUNNING dev server (synthetic data; builds links only, never sends).
//   node scripts/e2e-whatsapp.mjs <nurse email> <report id>
import { DATA_DIR, DB_FILE } from "./data-dir.mjs";
import { createHash, randomBytes } from "node:crypto";
import Database from "better-sqlite3";

const BASE = "http://localhost:3000";
const [email, reportId] = process.argv.slice(2);
const db = new Database(DB_FILE);
const user = db.prepare("select id from NurseUser where email = ?").get(email);
const token = randomBytes(32).toString("base64url");
const sid = createHash("sha256").update(token).digest("hex");
db.prepare("insert into Session (id, userId, createdAt, expiresAt, lastSeenAt) values (?, ?, ?, ?, ?)").run(sid, user.id, new Date().toISOString(), new Date(Date.now() + 3600_000).toISOString(), new Date().toISOString());
const cookie = `sas_session=${token}`;
let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + x : ""}`); };
const api = async (method, path, body, auth = true) => {
  const r = await fetch(BASE + path, { method, headers: { ...(auth ? { cookie } : {}), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(120_000) });
  return { status: r.status, json: await r.json() };
};
const good = { phone: "+91 98765 43210", number_confirmed: true, consent: true };
try {
  const list = (await api("GET", `/api/reports/${reportId}/summaries`)).json.summaries;
  const approved = list.find((s) => s.language === "en" && s.status === "approved");
  check("approved English summary exists", !!approved, approved && `revision ${approved.revision}`);
  const sp = `/api/summaries/${approved.summary_id}/whatsapp`;

  check("unauthenticated → 401", (await api("POST", sp, { language: "en", ...good }, false)).status === 401);
  const pv = await api("POST", sp, { language: "en", dry_run: true });
  check("English preview", pv.status === 200 && pv.json.message.startsWith(`Hello ${pv.json.patient_name},`), `${pv.json.message?.length} chars`);
  check("preview does not include registered phone in message", !pv.json.registered_phone || !pv.json.message.includes(pv.json.registered_phone));
  check("missing consent → 400", (await api("POST", sp, { language: "en", ...good, consent: false })).json.code === "CONSENT_REQUIRED");
  check("unconfirmed number → 400", (await api("POST", sp, { language: "en", ...good, number_confirmed: false })).json.code === "CONSENT_REQUIRED");
  check("invalid number → 400", (await api("POST", sp, { language: "en", ...good, phone: "12345" })).json.code === "VALIDATION");

  const en = await api("POST", sp, { language: "en", ...good });
  const u = new URL(en.json.url);
  check("English wa.me link", en.status === 200 && u.origin + u.pathname === "https://wa.me/919876543210" && u.searchParams.get("text") === en.json.message, `${en.json.url.length} chars`);
  console.log("\n---- English message ----\n" + en.json.message + "\n-------------------------\n");

  for (const l of ["kn", "hi"]) {
    const t0 = Date.now();
    const noReview = await api("POST", sp, { language: l, ...good });
    check(`${l}: translation review required`, noReview.json.code === "CONSENT_REQUIRED");
    const r = await api("POST", sp, { language: l, ...good, translation_reviewed: true });
    if (r.json.ok) {
      const text = new URL(r.json.url).searchParams.get("text");
      check(`${l}: wa.me link (machine-translated)`, text === r.json.message && r.json.machine_translated, `${((Date.now() - t0) / 1000).toFixed(1)}s, URL ${r.json.url.length} chars`);
      check(`${l}: values/units unchanged`, ["g/dL", "/cumm", "lakh/cumm"].every((x) => text.includes(x)) && /10\.4/.test(text));
      console.log(`---- ${l} message (first 400 chars) ----\n${r.json.message.slice(0, 400)}…\n`);
    } else check(`${l}: wa.me link`, false, `${r.json.code}: ${r.json.message}`);
  }

  // Unapproved draft cannot be shared
  const draft = (await api("POST", `/api/reports/${reportId}/summaries`, { language: "en", mode: "template" })).json.summary;
  const blocked = await api("POST", `/api/summaries/${draft.summary_id}/whatsapp`, { language: "en", ...good });
  check("unapproved draft → 409 NOT_APPROVED", blocked.status === 409 && blocked.json.code === "NOT_APPROVED");
  check("missing summary → 404", (await api("POST", `/api/summaries/00000000-0000-0000-0000-000000000000/whatsapp`, { language: "en", dry_run: true })).status === 404);

  const audits = db.prepare("select phoneMasked, status from WhatsAppShareAudit order by createdAt desc limit 3").all();
  check("shares audited with masked number only", audits.length >= 3 && audits.every((a) => a.phoneMasked === "+91xxxxxx3210" && a.status === "prepared"));
} finally {
  db.prepare("delete from Session where id = ?").run(sid);
  db.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}
