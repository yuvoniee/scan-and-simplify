// Summary feature check against a RUNNING dev server (synthetic data only).
//   node scripts/e2e-summary.mjs <nurse email> <report id> [template|ai]
// Creates a short-lived session for the LOCAL DEMO nurse directly in the database.
import { DATA_DIR, DB_FILE } from "./data-dir.mjs";
import { createHash, randomBytes } from "node:crypto";
import Database from "better-sqlite3";

const BASE = "http://localhost:3000";
const [email, reportId, mode = "template"] = process.argv.slice(2);
const db = new Database(DB_FILE);
const user = db.prepare("select id from NurseUser where email = ?").get(email);
if (!user) throw new Error("nurse not found");
const token = randomBytes(32).toString("base64url");
const sid = createHash("sha256").update(token).digest("hex");
db.prepare("insert into Session (id, userId, createdAt, expiresAt, lastSeenAt) values (?, ?, ?, ?, ?)").run(sid, user.id, new Date().toISOString(), new Date(Date.now() + 3600_000).toISOString(), new Date().toISOString());
const cookie = `sas_session=${token}`;
let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + x : ""}`); };
const api = async (method, path, body, timeout = 120_000) => {
  const r = await fetch(BASE + path, { method, headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeout) });
  return { status: r.status, json: await r.json() };
};

try {
  for (const l of ["hi", "kn"]) {
    const r = await api("POST", `/api/reports/${reportId}/summaries`, { language: l, mode: "template" });
    check(`${l} unavailable`, r.status === 422 && r.json.code === "LANGUAGE_NOT_SUPPORTED");
  }
  const t0 = Date.now();
  const gen = await api("POST", `/api/reports/${reportId}/summaries`, { language: "en", mode }, 700_000);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const s = gen.json.summary;
  check(`English summary generated (${mode})`, gen.status === 201 && s?.status === "draft", `${secs}s · source=${s?.model?.startsWith("template:") ? "template" : "AI"} · model=${s?.model}${gen.json.fallback ? ` · FALLBACK from ${gen.json.fallback.code}` : ""}`);
  if (s) {
    check("no blocking issues", !s.warnings.some((w) => w.blocking), s.warnings.map((w) => w.code).join(",") || "none");
    console.log("\n---- summary text ----");
    for (const [k, v] of Object.entries(s.content)) console.log(`[${k}] ${v}`);
    console.log("----------------------\n");
    const noConfirm = await api("POST", `/api/summaries/${s.summary_id}/approve`, { content: s.content });
    check("not approved without explicit nurse confirmation", noConfirm.status === 400);
    const ap = await api("POST", `/api/summaries/${s.summary_id}/approve`, { content: s.content, confirm_reviewed: true, acknowledge_warnings: true });
    check("nurse approval recorded", ap.status === 200 && ap.json.summary.status === "approved", ap.json.summary?.approved_by_name);
    const list = await api("GET", `/api/reports/${reportId}/summaries`);
    check("saved and retrievable", list.json.summaries.some((x) => x.summary_id === s.summary_id && x.status === "approved"), `enabled languages: ${list.json.enabled_languages}`);
  }
} finally {
  db.prepare("delete from Session where id = ?").run(sid);
  db.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}
