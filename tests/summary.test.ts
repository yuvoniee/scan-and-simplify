import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { buildFacts, extractNumbers } from "../src/lib/summary/facts";
import { buildSummaryPrompt } from "../src/lib/summary/prompt";
import { checkSummary, isDegenerate, parseSummary, scriptRatio } from "../src/lib/summary/validate";
import { classifyReport } from "../src/lib/clinical/engine";
import { generateSummary } from "../src/lib/summary/generate";
import { fixtureRule, fixtureTest } from "./fixtures/nonclinical-rules";
import type { VerifiedReport } from "../src/lib/patients/types";

const adult = { age_years: 40, sex: "female" as const };
function report(tests: ReturnType<typeof fixtureTest>[], over: Partial<VerifiedReport> = {}): VerifiedReport {
  return {
    report_id: "R-AAAAAAA1", patient_id: "P-AAAAAAA1", status: "verified", report_date_printed: "20/11/2026", report_date: "2026-11-20",
    uploaded_at: new Date().toISOString(), verified_at: new Date().toISOString(), verified_by: "Test", document_type: "Fixture panel",
    hospital_or_lab: "Synthetic Lab", doctor_name: null, printed_patient: { name: null, age: null, gender: null, phone: null },
    tests, extraction_notes: [], file: null, submission_id: "x", classification: null, classification_id: null, reviews: [], ...over,
  };
}
const factsFor = (tests: ReturnType<typeof fixtureTest>[], rules = [fixtureRule()], over: Partial<VerifiedReport> = {}) => {
  const r = report(tests, over);
  return buildFacts(r, classifyReport(r.tests, adult, rules, { reportVerified: true }));
};
const good = (attention: string) => ({ overview: "This is a Fixture panel report.", findings: "Fixture Analyte was measured.", attention, normal: "Some results are within range.", understanding: "Talk to a health worker." });

test("facts carry the deterministic classification (red/orange/yellow/green) — AI never computes it", () => {
  const f = factsFor([fixtureTest("95"), fixtureTest("85"), fixtureTest("75"), fixtureTest("50")]);
  assert.deepEqual(f.results.map((r) => r.severity), ["red", "orange", "yellow", "green"]);
  assert.equal(f.overall, "red");
  const prompt = buildSummaryPrompt(f, "kn");
  assert.match(prompt, /"severity": "red"/);
  assert.match(prompt, /Kannada script/);
  assert.match(prompt, /Do NOT diagnose/);
});

test("only-green report and missing fields are represented honestly", () => {
  const green = factsFor([fixtureTest("50"), fixtureTest("60")]);
  assert.equal(green.overall, "green");
  const missing = factsFor([fixtureTest(null), fixtureTest("50", { reference_range: null })], [], { document_type: null, hospital_or_lab: null, report_date_printed: null });
  assert.deepEqual(missing.missing, ["report type", "hospital or laboratory", "report date", "result for Fixture Analyte", "printed reference range for Fixture Analyte"]);
  assert.ok(missing.results.every((r) => r.severity === "grey"));
});

test("numbers not on the report are flagged; numbers from the report are allowed", () => {
  const f = factsFor([fixtureTest("75")]);
  assert.deepEqual(checkSummary(good("Fixture Analyte is 75 fx/L, outside 30 - 70."), f), []);
  const w = checkSummary(good("Fixture Analyte is 76 fx/L."), f);
  assert.deepEqual(w.map((x) => [x.code, x.blocking]), [["UNKNOWN_NUMBER", true], ["MISSING_VALUE", true]]);
  // Unit altered/translated → blocking
  const u = checkSummary(good("Fixture Analyte is 75 units per litre."), f);
  assert.deepEqual(u.map((x) => x.code), ["MISSING_UNIT"]);
  assert.deepEqual(extractNumbers("1,200 and 12.0"), ["1200", "12"]);
});

test("red/orange/yellow findings must be mentioned", () => {
  const f = factsFor([fixtureTest("95")]);
  const w = checkSummary({ ...good("Nothing needs attention."), findings: "All fine." }, f);
  assert.ok(w.some((x) => x.code === "MISSING_FINDING" && x.detail === "Fixture Analyte"));
});

test("medicine, diagnosis and false reassurance are flagged in English, Hindi and Kannada", () => {
  const f = factsFor([fixtureTest("50")]);
  const codes = (attention: string) => checkSummary(good(attention), f).map((x) => x.code);
  assert.ok(codes("Take iron tablets twice a day.").includes("MEDICATION_OR_TREATMENT"));
  assert.ok(codes("You have anaemia.").includes("DIAGNOSIS_LANGUAGE"));
  assert.ok(codes("You are healthy, nothing to worry about.").includes("REASSURANCE"));
  assert.ok(codes("आपको यह दवा लेनी चाहिए।").includes("MEDICATION_OR_TREATMENT"));
  assert.ok(codes("आपको एनीमिया है।").includes("DIAGNOSIS_LANGUAGE"));
  assert.ok(codes("ಈ ಮಾತ್ರೆ ತೆಗೆದುಕೊಳ್ಳಿ.").includes("MEDICATION_OR_TREATMENT"));
  assert.ok(codes("ನಿಮಗೆ ರಕ್ತಹೀನತೆ ಇದೆ.").includes("DIAGNOSIS_LANGUAGE"));
  assert.deepEqual(codes("Fixture Analyte is within the printed range."), []);
});

test("degenerate (repetition-loop) output is detected and rejected", () => {
  // Pattern observed from the local 4B model when asked for Kannada.
  const loop = "ಇಂತಹ ಫಲಿತಾಂಶಗಳನ್ನು ವಿಶ್ವಾಸಿಸಿ, " + "ವಿಷಯವಾಗಿ ".repeat(40);
  assert.equal(isDegenerate(loop), true);
  assert.equal(isDegenerate("ಇದು ಪೂರ್ಣ ರಕ್ತ ಪರಿಶೀಲನೆಯ ವರದಿ. ಹೆಮೊಗ್ಲೋಬಿನ್ 10.4 g/dL ಆಗಿದೆ, ಇದು ಮುದ್ರಿತ ಮಿತಿಯ ಹೊರಗೆ ಇದೆ."), false);
  assert.deepEqual(parseSummary(JSON.stringify({ ...good(loop) })), { ok: false, reason: "degenerate" });
  assert.deepEqual(parseSummary("not json at all"), { ok: false, reason: "not_json" });
  assert.deepEqual(parseSummary(JSON.stringify({ overview: "x" })), { ok: false, reason: "wrong_shape" });
  assert.equal(parseSummary("```json\n" + JSON.stringify(good("ok")) + "\n```").ok, true);
});

function fakeOllama(reply: (body: string) => [number, string]) {
  return new Promise<{ url: string; close: () => void }>((resolve) => {
    const srv = http.createServer((req, res) => {
      let b = "";
      req.on("data", (c) => (b += c));
      req.on("end", () => {
        const [status, text] = reply(b);
        res.writeHead(status, { "content-type": "application/json" });
        res.end(text);
      });
    }).listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, close: () => srv.close() }));
  });
}

async function withOllama(url: string, fn: () => Promise<void>) {
  const prev = { b: process.env.OLLAMA_BASE_URL, t: process.env.OLLAMA_TIMEOUT_MS, s: process.env.OLLAMA_SUMMARY_TIMEOUT_MS };
  process.env.OLLAMA_BASE_URL = url;
  process.env.OLLAMA_TIMEOUT_MS = "5000";
  process.env.OLLAMA_SUMMARY_TIMEOUT_MS = "5000"; // summaries use their own (long) timeout
  try {
    await fn();
  } finally {
    process.env.OLLAMA_BASE_URL = prev.b;
    process.env.OLLAMA_TIMEOUT_MS = prev.t;
    process.env.OLLAMA_SUMMARY_TIMEOUT_MS = prev.s;
  }
}

test("generation: Ollama unavailable / model missing / invalid / degenerate → clear error codes", async () => {
  const f = factsFor([fixtureTest("75")]);
  const code = async () => generateSummary(f, "hi").then(() => "ok", (e) => e.code);

  await withOllama("http://127.0.0.1:1", async () => assert.equal(await code(), "OLLAMA_UNAVAILABLE"));

  const missing = await fakeOllama(() => [404, JSON.stringify({ error: "model not found" })]);
  await withOllama(missing.url, async () => assert.equal(await code(), "MODEL_NOT_FOUND"));
  missing.close();

  const garbage = await fakeOllama(() => [200, JSON.stringify({ message: { content: "Sure! {oops" } })]);
  await withOllama(garbage.url, async () => assert.equal(await code(), "INVALID_MODEL_RESPONSE"));
  garbage.close();

  const loop = await fakeOllama(() => [200, JSON.stringify({ message: { content: JSON.stringify(good("ವಿಷಯವಾಗಿ ".repeat(50))) } })]);
  await withOllama(loop.url, async () => assert.equal(await code(), "POOR_LANGUAGE_OUTPUT"));
  loop.close();

  let sentBody = "";
  const ok = await fakeOllama((b) => ((sentBody = b), [200, JSON.stringify({ message: { content: JSON.stringify(good("Fixture Analyte is 76.")) } })]));
  await withOllama(ok.url, async () => {
    // Altered value → blocking → thrown, never returned for saving.
    await assert.rejects(generateSummary(f, "en"), (e: { code?: string; issues?: { code: string }[] }) => e.code === "FAILED_SAFETY_CHECKS" && e.issues!.some((i) => i.code === "UNKNOWN_NUMBER"));
  });
  ok.close();

  const valid = await fakeOllama(() => [200, JSON.stringify({ message: { content: JSON.stringify(good("Fixture Analyte is 75 fx/L, outside 30 - 70.")) } })]);
  await withOllama(valid.url, async () => {
    const r = await generateSummary(f, "en");
    assert.deepEqual(r.warnings, []);
    assert.ok(r.seconds >= 0);
  });
  valid.close();
  const sent = JSON.parse(sentBody);
  assert.equal(sent.think, false);
  assert.equal(sent.options.repeat_penalty, 1.3);
  assert.ok(!("images" in sent.messages[0]));
});

test("script check: Hindi/Kannada must be in their own script; English test names and units are allowed", () => {
  const f = factsFor([fixtureTest("75")]);
  const kn = { overview: "ಇದು ಒಂದು ಪರೀಕ್ಷಾ ವರದಿ.", findings: "Fixture Analyte ಫಲಿತಾಂಶ 75 fx/L ಆಗಿದೆ.", attention: "Fixture Analyte 75 fx/L ಮುದ್ರಿತ ಮಿತಿ 30 - 70 ರ ಹೊರಗೆ ಇದೆ.", normal: "ಯಾವುದೂ ಇಲ್ಲ.", understanding: "ಆರೋಗ್ಯ ಕಾರ್ಯಕರ್ತರೊಂದಿಗೆ ಮಾತನಾಡಿ." };
  assert.deepEqual(checkSummary(kn, f, "kn"), []);
  const latin = { ...kn, understanding: "Please talk to a health worker about this." };
  assert.ok(checkSummary(latin, f, "kn").some((w) => w.code === "WRONG_SCRIPT" && w.blocking));
  const hindiInKn = { ...kn, overview: "यह एक परीक्षण रिपोर्ट है।" };
  assert.ok(checkSummary(hindiInKn, f, "kn").some((w) => w.code === "WRONG_SCRIPT"));
  const chinese = { ...kn, normal: "ಯಾವುದೂ ಇಲ್ಲ 正常." };
  assert.ok(checkSummary(chinese, f, "kn").some((w) => w.code === "WRONG_SCRIPT"));
  assert.ok(scriptRatio("यह रिपोर्ट है", "hi") > 0.9);
});

test("patient name comes from the verified record and is allowed in text", () => {
  const r = report([fixtureTest("50")]);
  const f = buildFacts(r, classifyReport(r.tests, adult, [], { reportVerified: true }), "Test Patient Alpha");
  assert.equal(f.patient_name, "Test Patient Alpha");
  assert.match(buildSummaryPrompt(f, "en"), /Test Patient Alpha/);
});

// ---------------------------------------------------------------- deterministic template + fallback
import { buildTemplateSummary, TEMPLATE_MODEL } from "../src/lib/summary/template";
import { produceSummary } from "../src/lib/summary/produce";

const withName = (tests: ReturnType<typeof fixtureTest>[], rules = [fixtureRule()], over: Partial<VerifiedReport> = {}) => {
  const r = report(tests, over);
  return buildFacts(r, classifyReport(r.tests, adult, rules, { reportVerified: true }), "Test Patient Alpha");
};

test("template: includes name, date, every value, unit and printed range; passes all safety checks", () => {
  const f = withName([fixtureTest("95"), fixtureTest("85"), fixtureTest("75"), fixtureTest("50")]);
  const t = buildTemplateSummary(f);
  const all = Object.values(t).join(" ");
  assert.match(t.overview, /Test Patient Alpha/);
  assert.match(t.overview, /20\/11\/2026/);
  assert.match(t.overview, /Fixture panel/);
  for (const v of ["95 fx/L", "85 fx/L", "75 fx/L", "50 fx/L"]) assert.ok(all.includes(v), v);
  assert.ok(all.includes("30 - 70"));
  assert.match(t.attention, /CRITICAL/);
  assert.match(t.attention, /URGENT/);
  assert.match(t.normal, /does not by itself mean you are in good health/);
  assert.match(t.understanding, /qualified doctor or health worker/);
  assert.deepEqual(checkSummary(t, f, "en"), []);
});

test("template: yellow-only report says 'not an emergency'; green-only and missing data handled honestly", () => {
  const yellow = buildTemplateSummary(withName([fixtureTest("75")], []));
  assert.match(yellow.attention, /does not by itself mean an emergency/);
  const green = withName([fixtureTest("50")], []);
  const g = buildTemplateSummary(green);
  assert.match(g.attention, /None of your results were outside/);
  assert.deepEqual(checkSummary(g, green, "en"), []);
  const missing = withName([fixtureTest(null), fixtureTest("50", { reference_range: null })], [], { document_type: null, hospital_or_lab: null, report_date_printed: null });
  const m = buildTemplateSummary(missing);
  assert.match(m.overview, /report type was not printed/);
  assert.match(m.overview, /no report date was printed/);
  assert.match(m.findings, /not recorded/);
  assert.match(m.understanding, /could not be confirmed/);
  assert.deepEqual(checkSummary(m, missing, "en"), []);
});

test("produce: template mode is instant and labelled as template", async () => {
  const f = withName([fixtureTest("75")], []);
  const t0 = Date.now();
  const r = await produceSummary(f, "en", "template");
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(r.source, "template");
  assert.equal(r.model, TEMPLATE_MODEL);
  assert.equal(r.fallback, null);
});

test("produce: AI unavailable / invalid → automatic template fallback (fast, mocked timeouts)", async () => {
  const f = withName([fixtureTest("75")], []);
  await withOllama("http://127.0.0.1:1", async () => {
    const t0 = Date.now();
    const r = await produceSummary(f, "en", "ai");
    assert.equal(r.source, "template");
    assert.equal(r.fallback?.code, "OLLAMA_UNAVAILABLE");
    assert.ok(Date.now() - t0 < 10_000, "must not hang");
  });
  const bad = await fakeOllama(() => [200, JSON.stringify({ message: { content: JSON.stringify(good("Fixture Analyte is 99 fx/L.")) } })]);
  await withOllama(bad.url, async () => {
    const r = await produceSummary(f, "en", "ai");
    assert.equal(r.source, "template");
    assert.equal(r.fallback?.code, "FAILED_SAFETY_CHECKS");
  });
  bad.close();
  // Simulated timeout: a server that never answers within the (mocked) 300 ms limit.
  const hang = await new Promise<{ url: string; close: () => void }>((resolve) => {
    const srv = http.createServer(() => {}).listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, close: () => srv.close() }));
  });
  process.env.OLLAMA_SUMMARY_TIMEOUT_MS = "300";
  process.env.OLLAMA_BASE_URL = hang.url;
  try {
    const r = await produceSummary(f, "en", "ai");
    assert.equal(r.fallback?.code, "TIMEOUT");
    assert.equal(r.source, "template");
  } finally {
    delete process.env.OLLAMA_SUMMARY_TIMEOUT_MS;
    delete process.env.OLLAMA_BASE_URL;
    hang.close();
  }
});

test("produce: AI success is labelled as AI (still a draft for the nurse)", async () => {
  const f = withName([fixtureTest("75")], []);
  const ok = await fakeOllama(() => [200, JSON.stringify({ message: { content: JSON.stringify(good("Fixture Analyte is 75 fx/L, outside 30 - 70.")) } })]);
  await withOllama(ok.url, async () => {
    const r = await produceSummary(f, "en", "ai");
    assert.equal(r.source, "ai");
    assert.notEqual(r.model, TEMPLATE_MODEL);
  });
  ok.close();
});

test("produce: Hindi and Kannada are unavailable", async () => {
  const f = withName([fixtureTest("75")], []);
  for (const l of ["hi", "kn"] as const) {
    await assert.rejects(produceSummary(f, l, "template"), (e: { code?: string }) => e.code === "LANGUAGE_NOT_SUPPORTED");
  }
});

test("wording checks ignore names copied from the report (e.g. 'Diagnostic Lab')", () => {
  const r = report([fixtureTest("50")], { hospital_or_lab: "Synthetic Diagnostic Lab" });
  const f = buildFacts(r, classifyReport(r.tests, adult, [], { reportVerified: true }), "Test Patient Alpha");
  const t = buildTemplateSummary(f);
  assert.match(t.overview, /Synthetic Diagnostic Lab/);
  assert.deepEqual(checkSummary(t, f, "en"), []);
  // …but the model's own diagnostic wording is still flagged.
  assert.ok(checkSummary({ ...t, understanding: "This may mean a diagnosis of anaemia." }, f, "en").some((w) => w.code === "DIAGNOSIS_LANGUAGE"));
});
