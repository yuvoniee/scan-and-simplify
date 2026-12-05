// Live translation check against a RUNNING dev server + the real MyMemory API (synthetic data only).
//   node scripts/e2e-translate.mjs <nurse email> <report id>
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
const api = async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(120_000) });
  return { status: r.status, json: await r.json() };
};
const nums = (s) => (s.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []).map(Number).sort((a, b) => a - b).join(",");

try {
  const list = await api("GET", `/api/reports/${reportId}/summaries`);
  const en = list.json.summaries.find((s) => s.language === "en");
  check("English summary available (English selection)", !!en, en ? `revision ${en.revision}, ${en.status}` : "");
  for (const lang of ["kn", "hi"]) {
    const t0 = Date.now();
    const r = await api("POST", `/api/summaries/${en.summary_id}/translate`, { language: lang });
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    check(`${lang} translation`, r.status === 200 && r.json.ok, r.json.ok ? `${secs}s` : `${r.json.code}: ${r.json.message}`);
    if (!r.json.ok) continue;
    let allSame = true;
    for (const k of Object.keys(en.content)) {
      const same = nums(en.content[k]) === nums(r.json.content[k]);
      if (!same) allSame = false;
    }
    check(`${lang}: every number identical to English`, allSame);
    const all = Object.values(r.json.content).join(" ");
    const units = ["g/dL", "/cumm", "lakh/cumm", "fL"].filter((u) => Object.values(en.content).join(" ").includes(u));
    check(`${lang}: units kept exactly`, units.every((u) => all.includes(u)), units.join(" "));
    check(`${lang}: patient name & date kept`, all.includes("Test Patient Alpha") && all.includes("20/11/2026"));
    const script = lang === "kn" ? /[ಀ-೿]/g : /[ऀ-ॿ]/g;
    check(`${lang}: written in ${lang === "kn" ? "Kannada" : "Devanagari"} script`, (all.match(script) ?? []).length > 100);
    console.log(`\n---- ${lang} ----`);
    for (const [k, v] of Object.entries(r.json.content)) console.log(`[${k}] ${v}`);
    console.log("");
    const t1 = Date.now();
    const again = await api("POST", `/api/summaries/${en.summary_id}/translate`, { language: lang });
    check(`${lang}: repeat request served from cache`, again.json.ok && Date.now() - t1 < 1500, `${Date.now() - t1}ms`);
  }
  const bad = await api("POST", `/api/summaries/${en.summary_id}/translate`, { language: "ta" });
  check("unsupported language rejected", bad.status === 400);
} finally {
  db.prepare("delete from Session where id = ?").run(sid);
  db.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}
