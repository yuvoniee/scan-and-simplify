// Login / logout check against a RUNNING dev server, using the real login form
// (server actions work as plain HTML form posts). Synthetic test account only.
//   node scripts/e2e-auth.mjs <email> <password-file>
import { DATA_DIR, DB_FILE } from "./data-dir.mjs";
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

const BASE = "http://localhost:3000";
const [email, pwFile] = process.argv.slice(2);
const password = readFileSync(pwFile, "utf8").trim();
let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${x ? "  — " + x : ""}`); };

/** Collect the hidden server-action inputs of the first <form> on a page. */
async function formFields(path, cookie = "") {
  const html = await (await fetch(BASE + path, { headers: { cookie } })).text();
  const fd = new FormData();
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = m[0].match(/name="([^"]*)"/)?.[1];
    const value = m[0].match(/value="([^"]*)"/)?.[1] ?? "";
    if (name) fd.append(name, value.replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  }
  return fd;
}
const sessionCookie = (res) => (res.headers.getSetCookie?.() ?? []).find((c) => c.startsWith("sas_session="));

// Wrong password
let fd = await formFields("/login");
fd.append("email", email); fd.append("password", "definitely-wrong-password");
let res = await fetch(BASE + "/login", { method: "POST", body: fd, redirect: "manual" });
check("wrong password → no session cookie", !sessionCookie(res) && res.status === 200);

// Correct password
fd = await formFields("/login");
fd.append("email", email); fd.append("password", password);
res = await fetch(BASE + "/login", { method: "POST", body: fd, redirect: "manual" });
const set = sessionCookie(res);
check("login sets httpOnly session cookie", !!set && /HttpOnly/i.test(set) && /SameSite=lax/i.test(set), `status ${res.status}`);
const cookie = set?.split(";")[0] ?? "";
const db = new Database(DB_FILE, { readonly: true });
const rawToken = cookie.split("=")[1] ?? "";
check("raw token NOT stored in database (only its hash)", !db.prepare("select 1 from Session where id = ?").get(rawToken));

res = await fetch(BASE + "/dashboard", { headers: { cookie }, redirect: "manual" });
check("dashboard reachable when signed in", res.status === 200);
const html = await res.text();
check("dashboard shows Clinical review", html.includes("Clinical review"));

// Persistence: same cookie works on a later request (server keeps session in SQLite)
res = await fetch(BASE + "/patients", { headers: { cookie }, redirect: "manual" });
check("patient register reachable", res.status === 200 && (await res.text()).includes("P-KFPZ48XV"));

// Logout via the Settings page form
fd = await formFields("/settings", cookie);
res = await fetch(BASE + "/settings", { method: "POST", body: fd, headers: { cookie }, redirect: "manual" });
const cleared = (res.headers.getSetCookie?.() ?? []).find((c) => c.startsWith("sas_session="));
check("logout clears cookie", !!cleared && /(Max-Age=0|Expires=Thu, 01 Jan 1970)/i.test(cleared), `status ${res.status}`);
res = await fetch(BASE + "/dashboard", { headers: { cookie }, redirect: "manual" });
check("old session no longer valid after logout", res.status === 307 && (res.headers.get("location") ?? "").includes("/login"));

const audits = db.prepare("select action from AuditEvent where action like 'auth.%' order by id desc limit 3").all().map((r) => r.action);
check("login/logout audited", audits.includes("auth.login") && audits.includes("auth.logout") && audits.includes("auth.login_failed"), audits.join(", "));
db.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
