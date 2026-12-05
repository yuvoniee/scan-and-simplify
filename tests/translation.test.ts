/** MyMemory translation: value protection + client behaviour against a FAKE MyMemory server. Synthetic data only. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { numbersPreserved, protect, protectedTerms, restore } from "../src/lib/translation/protect";
import { buildFacts } from "../src/lib/summary/facts";
import { buildTemplateSummary } from "../src/lib/summary/template";
import { classifyReport } from "../src/lib/clinical/engine";
import type { VerifiedReport } from "../src/lib/patients/types";

const tests: VerifiedReport["tests"] = [
  { test_name: "Haemoglobin", result: "11.2", unit: "g/dL", reference_range: "12.0 - 15.5", source_text: null, confidence: "clear" },
  { test_name: "Total WBC Count", result: "8500", unit: "/cumm", reference_range: "4000 - 11000", source_text: null, confidence: "clear" },
  { test_name: "Platelet Count", result: "3.1", unit: "lakh/cumm", reference_range: "1.5 - 4.5", source_text: null, confidence: "clear" },
  { test_name: "MCV", result: "86", unit: "fL", reference_range: "80 - 100", source_text: null, confidence: "clear" },
  { test_name: "Blood Group", result: "O Positive", unit: null, reference_range: null, source_text: null, confidence: "clear" },
];
const report = {
  report_id: "R-AAAAAAA1", patient_id: "P-AAAAAAA1", status: "verified", report_date_printed: "21/11/2026", report_date: "2026-11-21",
  uploaded_at: "", verified_at: "", verified_by: "", document_type: "COMPLETE BLOOD COUNT", hospital_or_lab: "SUNRISE CLINICAL DIAGNOSTICS",
  doctor_name: null, printed_patient: { name: null, age: null, gender: null, phone: null }, tests, extraction_notes: [], file: null,
  submission_id: "x", classification: null, classification_id: null, reviews: [],
} satisfies VerifiedReport;
const facts = buildFacts(report, classifyReport(tests, { age_years: 29, sex: "female" }, [], { reportVerified: true }), "Ananya Sharma");
const summary = buildTemplateSummary(facts);

// ---- fake MyMemory ----
let mode: "ok" | "error" | "ratelimit" | "quota" | "drop" = "ok";
const seen: string[] = [];
let server: http.Server;
let mod: typeof import("../src/lib/translation/mymemory");
let tr: typeof import("../src/lib/translation/summary");

before(async () => {
  server = http.createServer((req, res) => {
    const q = new URL(req.url!, "http://x").searchParams.get("q") ?? "";
    seen.push(q);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (mode === "error") return send(500, { responseStatus: 500, responseData: { translatedText: "" } });
    if (mode === "ratelimit") return send(429, { responseStatus: 429 });
    if (mode === "quota") return send(200, { responseStatus: 200, quotaFinished: true, responseData: { translatedText: "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY" } });
    // "Translate": prefix each sentence with a Kannada word and keep placeholders (like the real API).
    let text = `ಅನುವಾದ ${q}`;
    if (mode === "drop") text = text.replace(/\[\[1\]\]/, ""); // translator loses a protected value
    send(200, { responseStatus: 200, responseData: { translatedText: text } });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  process.env.MYMEMORY_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/get`;
  mod = await import("../src/lib/translation/mymemory");
  tr = await import("../src/lib/translation/summary");
});
after(() => server.close());

test("protect hides names, values, units, ranges and dates; restore puts them back exactly", () => {
  const terms = protectedTerms(facts);
  const { text, tokens } = protect(summary.findings, terms);
  for (const secret of ["Ananya", "11.2", "g/dL", "12.0 - 15.5", "lakh/cumm", "Haemoglobin", "8500"]) {
    assert.ok(!text.includes(secret), `"${secret}" must not be sent to the translator`);
  }
  assert.ok(!/\d+(?!\]\])/.test(text.replace(/\[\[\d+\]\]/g, "")), "no bare numbers left");
  assert.equal(restore(text, tokens), summary.findings);
  const ov = protect(summary.overview, terms);
  assert.ok(!ov.text.includes("Ananya Sharma") && !ov.text.includes("21/11/2026") && !ov.text.includes("SUNRISE"));
  assert.equal(restore(ov.text, ov.tokens), summary.overview);
});

test("restore rejects lost, unknown or malformed placeholders", () => {
  const { text, tokens } = protect("Haemoglobin is 11.2 g/dL.", protectedTerms(facts));
  assert.throws(() => restore(text.replace("[[1]]", ""), tokens));
  assert.throws(() => restore(text + " [[99]]", tokens));
  assert.throws(() => restore(text + " [[", tokens));
  assert.equal(restore(text.replace("[[1]]", "[[ 1 ]]"), tokens), "Haemoglobin is 11.2 g/dL."); // tolerant of spacing
  assert.equal(numbersPreserved("11.2 and 12.0 - 15.5", "x 11.2 y 12.0 - 15.5"), true);
  assert.equal(numbersPreserved("11.2 and 12.0", "x 11.3 y 12.0"), false);
});

test("Kannada translation: values/units/ranges unchanged; identifying details never sent", async () => {
  mode = "ok";
  mod.clearTranslationCache();
  seen.length = 0;
  const out = await tr.translateSummary(summary, facts, "kn");
  const all = Object.values(out).join(" ");
  for (const v of ["11.2 g/dL", "12.0 - 15.5", "8500 /cumm", "3.1 lakh/cumm", "86 fL", "80 - 100", "Ananya Sharma", "21/11/2026", "O Positive"]) {
    assert.ok(all.includes(v), v);
  }
  assert.match(out.overview, /ಅನುವಾದ/);
  const sent = seen.join(" ");
  for (const secret of ["Ananya", "SUNRISE", "11.2", "g/dL", "21/11/2026"]) assert.ok(!sent.includes(secret), `leaked: ${secret}`);
});

test("Hindi uses the hi langpair and is cached (no repeated API calls)", async () => {
  mode = "ok";
  mod.clearTranslationCache();
  seen.length = 0;
  await tr.translateSummary(summary, facts, "hi");
  const calls = seen.length;
  assert.ok(calls >= 5);
  await tr.translateSummary(summary, facts, "hi");
  assert.equal(seen.length, calls, "second translation must come from cache");
});

test("long summaries are split into chunks under the 500-byte limit", async () => {
  mode = "ok";
  mod.clearTranslationCache();
  seen.length = 0;
  const long = { ...summary, understanding: Array.from({ length: 40 }, (_, i) => `Sentence ${i} explains that a health worker should review Haemoglobin with you.`).join(" ") };
  const out = await tr.translateSummary(long, facts, "kn");
  assert.ok(seen.every((q) => Buffer.byteLength(q, "utf8") <= 500));
  assert.ok(seen.length > 6);
  assert.equal((out.understanding.match(/Haemoglobin/g) ?? []).length, 40);
  assert.ok(mod.chunk("word ".repeat(400)).every((c) => Buffer.byteLength(c) <= 450));
});

test("failures: server error, rate limit, quota, altered values → clear error codes (no partial result)", async () => {
  for (const [m, code] of [["error", "BAD_RESPONSE"], ["ratelimit", "RATE_LIMITED"], ["quota", "RATE_LIMITED"], ["drop", "VALUES_ALTERED"]] as const) {
    mode = m;
    mod.clearTranslationCache();
    await assert.rejects(tr.translateSummary(summary, facts, "kn"), (e: { code?: string }) => e.code === code, m);
  }
  // Unreachable service → UNAVAILABLE (UI then shows English + Retry)
  const prev = process.env.MYMEMORY_URL;
  process.env.MYMEMORY_URL = "http://127.0.0.1:1/get";
  mod.clearTranslationCache();
  try {
    await assert.rejects(tr.translateSummary(summary, facts, "kn"), (e: { code?: string }) => e.code === "UNAVAILABLE");
  } finally {
    process.env.MYMEMORY_URL = prev;
    mode = "ok";
  }
});
