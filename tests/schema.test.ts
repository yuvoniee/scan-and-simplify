import { test } from "node:test";
import assert from "node:assert/strict";
import { parseExtraction } from "../src/lib/extraction/schema";

test("malformed JSON is reported, not thrown", () => {
  assert.deepEqual(parseExtraction("Sure! Here is the data: {oops"), { ok: false, reason: "not_json" });
  assert.deepEqual(parseExtraction(""), { ok: false, reason: "not_json" });
});

test("wrong shape is rejected", () => {
  assert.deepEqual(parseExtraction(`{"tests": "none"}`), { ok: false, reason: "wrong_shape" });
});

test("missing sections default to nulls / empty", () => {
  const r = parseExtraction(`{}`);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.data.patient.name, null);
  assert.equal(r.data.document.report_date, null);
  assert.deepEqual(r.data.tests, []);
});

test("normalises placeholders, numbers and confidence", () => {
  const r = parseExtraction(
    "```json\n" +
      JSON.stringify({
        patient: { name: "Test Patient", age: 34, gender: "N/A", phone: "" },
        document: { document_type: "CBC", hospital_or_lab: null, report_date: "null", doctor_name: undefined },
        tests: [
          { test_name: "Haemoglobin", result: 11.2, unit: "g/dL", reference_range: "12-15", source_text: "Hb 11.2", confidence: "clear" },
          { test_name: "WBC", result: "8?00", unit: null, reference_range: null, source_text: null, confidence: "high" },
          { test_name: null, result: null, unit: null, reference_range: null, source_text: null, confidence: "clear" },
        ],
        extraction_notes: ["bottom edge cut off", 42],
      }) +
      "\n```"
  );
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.data.patient.age, "34");
  assert.equal(r.data.patient.gender, null);
  assert.equal(r.data.patient.phone, null);
  assert.equal(r.data.document.report_date, null);
  assert.equal(r.data.tests.length, 2); // empty row dropped
  assert.equal(r.data.tests[0].result, "11.2");
  assert.equal(r.data.tests[1].confidence, "uncertain"); // anything but "clear"
  assert.deepEqual(r.data.extraction_notes, ["bottom edge cut off"]);
});
