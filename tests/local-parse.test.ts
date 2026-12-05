import { test } from "node:test";
import assert from "node:assert/strict";
import { LOCAL_READER_NOTE, parseReportText, parseRow } from "../src/lib/extraction/local-parse";

// Exact Tesseract output for the synthetic fixtures in tests/fixtures (decimal points lost by OCR included).
const CBC_OCR = `SYNTHETIC DIAGNOSTIC LAB (TEST DOCUMENT)
12 Sample Street, Demo Town
Patient Name: Test Patient Alpha Ref. Doctor: Dr. Demo Physician
Age/Sex: 34 Y / Female Report Date: 20/11/2026
COMPLETE BLOOD COUNT
Test Result Unit Reference Range
Haemoglobin 10.4 g/dL 12.0-15.5
Total WBC Count 7800 /cumm 4000 - 11000
Platelet Count 2.5 lakh/cumm 15-45
MCV 82 fL
Blood Group B Positive

*** End of report ***
`;

const SUGAR_OCR = `SYNTHETIC HEALTH LAB (TEST DOCUMENT)

Patient: Test Patient Beta Date: 21/11/2026

Age/Sex: 52 Y / Male

Mobile: +91 91234 56789

BLOOD SUGAR

Test Result Unit Reference Range
Fasting Glucose 92 mg/dL 70-110

HbA1c 6.1 % <57
`;

const row = (t: { test_name: string | null; result: string | null; unit: string | null; reference_range: string | null }) =>
  `${t.test_name} | ${t.result} | ${t.unit ?? "-"} | ${t.reference_range ?? "-"}`;

test("no-AI reader: complete blood count — header fields and every row", () => {
  const e = parseReportText(CBC_OCR);
  assert.deepEqual(e.patient, { name: "Test Patient Alpha", age: "34 Y", gender: "Female", phone: null });
  assert.deepEqual(e.document, {
    document_type: "COMPLETE BLOOD COUNT",
    hospital_or_lab: "SYNTHETIC DIAGNOSTIC LAB (TEST DOCUMENT)",
    report_date: "20/11/2026",
    doctor_name: "Dr. Demo Physician",
  });
  assert.deepEqual(e.tests.map(row), [
    "Haemoglobin | 10.4 | g/dL | 12.0 - 15.5",
    "Total WBC Count | 7800 | /cumm | 4000 - 11000",
    "Platelet Count | 2.5 | lakh/cumm | 15 - 45",
    "MCV | 82 | fL | -",
    "Blood Group | B Positive | - | -",
  ]);
});

test("no-AI reader: every row is uncertain, so the nurse must check each before saving", () => {
  for (const t of [...parseReportText(CBC_OCR).tests, ...parseReportText(SUGAR_OCR).tests]) {
    assert.equal(t.confidence, "uncertain");
    assert.ok(t.source_text, "keeps the OCR line for comparison");
  }
  assert.equal(parseReportText(CBC_OCR).extraction_notes[0], LOCAL_READER_NOTE);
});

test("no-AI reader: a decimal point lost by OCR is flagged, not silently trusted", () => {
  const cbc = parseReportText(CBC_OCR).extraction_notes.join("\n");
  assert.match(cbc, /Platelet Count: 2\.5 doesn't fit the range "15 - 45" — a decimal point may have been missed/);
  assert.doesNotMatch(cbc, /Haemoglobin|WBC/, "rows that fit their range are not flagged");

  const sugar = parseReportText(SUGAR_OCR);
  assert.match(sugar.extraction_notes.join("\n"), /HbA1c: 6\.1 doesn't fit "< 57"/);
});

test("no-AI reader: blood sugar — phone, date, percent unit and '<' range", () => {
  const e = parseReportText(SUGAR_OCR);
  assert.deepEqual(e.patient, { name: "Test Patient Beta", age: "52 Y", gender: "Male", phone: "+91 91234 56789" });
  assert.equal(e.document.report_date, "21/11/2026");
  assert.equal(e.document.document_type, "BLOOD SUGAR");
  assert.equal(e.document.doctor_name, null, "nothing invented when the report has no doctor");
  assert.deepEqual(e.tests.map(row), ["Fasting Glucose | 92 | mg/dL | 70 - 110", "HbA1c | 6.1 | % | < 57"]);
});

test("no-AI reader: unreadable text gives an empty result with a clear note, never a guess", () => {
  const e = parseReportText("~~ ## blurry @@\n\n%%%");
  assert.deepEqual(e.tests, []);
  assert.deepEqual(e.patient, { name: null, age: null, gender: null, phone: null });
  assert.match(e.extraction_notes.join(" "), /No test results could be recognised/);
});

test("no-AI reader: single rows", () => {
  assert.equal(parseRow("Patient Name: Someone"), null, "header fields are not test rows");
  assert.equal(parseRow("Test Result Unit Reference Range"), null);
  assert.equal(row(parseRow("Serum Creatinine 0.9 mg/dL 0.6 - 1.2")!), "Serum Creatinine | 0.9 | mg/dL | 0.6 - 1.2");
  assert.equal(row(parseRow("Total Cholesterol 182 mg/dL < 200")!), "Total Cholesterol | 182 | mg/dL | < 200");
  assert.equal(row(parseRow("HBsAg Non-Reactive")!), "HBsAg | Non-Reactive | - | -");
  assert.equal(row(parseRow("ESR 12 mm/hr")!), "ESR | 12 | mm/hr | -");
});
