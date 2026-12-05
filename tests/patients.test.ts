import { test } from "node:test";
import assert from "node:assert/strict";
import { maskPhone, normalizeIndianPhone } from "../src/lib/patients/phone";
import { parsePrintedAge, parsePrintedDate, parsePrintedGender } from "../src/lib/patients/parse";
import { nameSimilarity, searchPatients, suggestMatches } from "../src/lib/patients/matching";
import { patientInputSchema, type Patient } from "../src/lib/patients/types";

test("phone normalisation handles +91, 0, spaces and hyphens", () => {
  for (const v of ["+91 98765 43210", "+91-98765-43210", "919876543210", "09876543210", "98765 43210", "(+91) 98765.43210"]) {
    assert.deepEqual(normalizeIndianPhone(v), { ok: true, value: "9876543210" }, v);
  }
  assert.deepEqual(normalizeIndianPhone(""), { ok: true, value: null });
  assert.deepEqual(normalizeIndianPhone(null), { ok: true, value: null });
});

test("invalid phone numbers are rejected with a message", () => {
  for (const v of ["12345", "5876543210", "98765432101234", "98765abc10", "+1 415 555 0100"]) {
    const r = normalizeIndianPhone(v);
    assert.equal(r.ok, false, v);
  }
  assert.equal(maskPhone("9876543210"), "98xxxxxx10");
});

test("printed age, gender and date parsing", () => {
  assert.equal(parsePrintedAge("34 Y"), 34);
  assert.equal(parsePrintedAge("34yrs"), 34);
  assert.equal(parsePrintedAge("8 M"), null); // months, not years
  assert.equal(parsePrintedAge(null), null);
  assert.equal(parsePrintedGender("F"), "female");
  assert.equal(parsePrintedGender("Male"), "male");
  assert.equal(parsePrintedGender("?"), null);
  assert.equal(parsePrintedDate("05/11/2026"), "2026-11-05"); // day-first
  assert.equal(parsePrintedDate("20-Nov-2026"), "2026-11-20");
  assert.equal(parsePrintedDate("2026-11-20"), "2026-11-20");
  assert.equal(parsePrintedDate("31/02/2026"), null);
  assert.equal(parsePrintedDate("yesterday"), null);
});

test("patient input validation", () => {
  assert.equal(patientInputSchema.safeParse({ full_name: "A", age_years: 30 }).success, false); // name too short
  assert.equal(patientInputSchema.safeParse({ full_name: "Test Person" }).success, false); // needs age or DOB
  assert.equal(patientInputSchema.safeParse({ full_name: "Test Person", age_years: "abc" }).success, false);
  assert.equal(patientInputSchema.safeParse({ full_name: "Test Person", age_years: 30, phone: "12345" }).success, false);
  const ok = patientInputSchema.safeParse({ full_name: "  Test Person ", age_years: "30", phone: "+91 98765 43210" });
  assert.ok(ok.success);
  if (ok.success) {
    assert.equal(ok.data.full_name, "Test Person");
    assert.equal(ok.data.age_years, 30);
    assert.equal(ok.data.phone, "9876543210");
  }
});

const now = new Date().toISOString();
const mk = (id: string, full_name: string, age: number, phone: string | null, gender: Patient["gender"] = null): Patient => ({
  patient_id: id, full_name, age_years: age, date_of_birth: null, gender, phone, address: null, created_at: now, updated_at: now,
});
const people = [
  mk("P-AAAAAAA1", "Kavya Ramesh", 30, "9876543210", "female"),
  mk("P-AAAAAAA2", "Ramesh Kumar", 58, "9876543210", "male"), // same family phone
  mk("P-AAAAAAA3", "Kavya Rajesh", 31, "9123456780", "female"), // similar name, different person
  mk("P-AAAAAAA4", "Abdul Rahman", 47, null, "male"),
];

test("name similarity is order-insensitive and tolerant of small spelling differences", () => {
  assert.ok(nameSimilarity("Ramesh Kumar", "Kumar Ramesh") > 0.95);
  assert.ok(nameSimilarity("Smt. Kavya Ramesh", "Kavya Ramesh") > 0.95);
  assert.ok(nameSimilarity("Kavya Ramesh", "Kavya Rajesh") > 0.75);
  assert.ok(nameSimilarity("Kavya Ramesh", "Abdul Rahman") < 0.6);
});

test("shared phone returns every family member as a suggestion, never just one", () => {
  const m = suggestMatches(people, { phone: "+91 98765 43210" });
  assert.deepEqual(m.map((x) => x.patient_id).sort(), ["P-AAAAAAA1", "P-AAAAAAA2"]);
  assert.ok(m.every((x) => x.reasons.includes("same_phone")));
});

test("name + age suggest matches when there is no phone", () => {
  const m = suggestMatches(people, { name: "Kavya Ramesh", age: 30 });
  assert.equal(m[0].patient_id, "P-AAAAAAA1");
  assert.ok(m.some((x) => x.patient_id === "P-AAAAAAA3")); // similar name also shown
  assert.ok(m[0].score > m.find((x) => x.patient_id === "P-AAAAAAA3")!.score);
});

test("age alone never creates a match", () => {
  assert.equal(suggestMatches(people, { name: "Completely Different", age: 30 }).length, 0);
});

test("register search by name, phone fragment and Patient ID", () => {
  assert.deepEqual(searchPatients(people, "kavya").map((p) => p.patient_id).sort(), ["P-AAAAAAA1", "P-AAAAAAA3"]);
  assert.equal(searchPatients(people, "43210").length, 2);
  assert.deepEqual(searchPatients(people, "p-aaaaaaa4").map((p) => p.patient_id), ["P-AAAAAAA4"]);
  assert.equal(searchPatients(people, "zzzz").length, 0);
});

test("search by an all-letter Patient ID works (regression)", () => {
  const p = mk("P-ABCDEFGH", "Letters Only", 30, null);
  assert.deepEqual(searchPatients([...people, p], "p-abcdefgh").map((x) => x.patient_id), ["P-ABCDEFGH"]);
  assert.deepEqual(searchPatients([...people, p], "P-ABCD").map((x) => x.patient_id), ["P-ABCDEFGH"]);
  // A name starting with P is still a name search.
  assert.ok(searchPatients([...people, mk("P-AAAAAAA9", "Priya Test", 25, null)], "Priya").length === 1);
});
