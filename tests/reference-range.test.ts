import { test } from "node:test";
import assert from "node:assert/strict";
import { checkReferenceRange, parseRange, parseResult } from "../src/lib/reference-range";

const check = (result: string | null, unit: string | null, reference_range: string | null) =>
  checkReferenceRange({ result, unit, reference_range }).status;

test("within / outside a simple range", () => {
  assert.equal(check("13.5", "g/dL", "12.0 - 15.5"), "within");
  assert.equal(check("10.2", "g/dL", "12.0 - 15.5"), "outside");
  assert.equal(check("16", "g/dL", "12.0–15.5 g/dL"), "outside");
  assert.equal(check("12.0", "g/dL", "12.0 to 15.5"), "within"); // inclusive bounds
});

test("one-sided ranges", () => {
  assert.equal(check("180", "mg/dL", "< 200"), "within");
  assert.equal(check("200", "mg/dL", "< 200"), "outside");
  assert.equal(check("5.6", "%", "<= 5.6"), "within");
  assert.equal(check("45", "mg/dL", "> 40"), "within");
  assert.equal(check("38", "U/L", "Up to 40"), "within");
});

test("handles thousands separators and H/L flags", () => {
  assert.equal(check("1,50,000", "/cumm", "1,50,000 - 4,50,000"), "unknown"); // Indian grouping: not guessed
  assert.equal(check("8,200", "/cumm", "4,000 - 11,000"), "within");
  assert.equal(check("17.2 H", "g/dL", "13 - 17"), "outside");
});

test("grey when anything is missing or ambiguous", () => {
  assert.equal(check(null, "g/dL", "12 - 15"), "unknown");
  assert.equal(check("13", "g/dL", null), "unknown");
  assert.equal(check("Negative", null, "Negative"), "unknown");
  assert.equal(check("<5", "mg/L", "0 - 6"), "unknown");
  assert.equal(check("13", "g/dL", "M: 13-17 F: 12-15"), "unknown");
  assert.equal(check("13", "g/dL", "see note"), "unknown");
});

test("grey when units are incompatible", () => {
  assert.equal(check("7.0", "mmol/L", "70 - 110 mg/dL"), "unknown");
  assert.equal(check("95", "mg/dl", "70 - 110 mg/dL"), "within"); // case-insensitive match
  assert.equal(check("12 mg/dL", "g/dL", "10 - 15"), "unknown"); // result carries a different unit
});

test("parsers reject nonsense", () => {
  assert.equal(parseRange("15 - 10"), null);
  assert.equal(parseResult("abc", null), null);
});
