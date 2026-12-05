import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTrends, numericValue } from "../src/lib/clinical/trends";
import { followUps } from "../src/lib/clinical/follow-up";
import type { ReportView } from "../src/lib/clinical/view";
import type { Patient } from "../src/lib/patients/types";

type R = { name: string; result: string; unit?: string | null; severity?: "green" | "yellow" | "orange" | "red" | "grey" };
const view = (id: string, patient: string, date: string, results: R[]): ReportView =>
  ({
    report: { report_id: id, patient_id: patient, report_date: date, uploaded_at: `${date}T10:00:00.000Z` },
    classification: {
      results: results.map((r) => ({ test_name: r.name, result: r.result, unit: r.unit ?? "g/dL", severity: r.severity ?? "green", reference_range: "12 - 15" })),
    },
  }) as unknown as ReportView;
const patient = (id: string) => ({ patient_id: id, full_name: id }) as Patient;

test("trends: plain numbers only", () => {
  assert.equal(numericValue("10.4"), 10.4);
  assert.equal(numericValue("7,800"), 7800);
  for (const bad of ["<5", "Positive", "2.5-3", "", null]) assert.equal(numericValue(bad), null);
});

test("trends: same test across reports, oldest first, matched despite spacing/case", () => {
  const t = buildTrends([
    view("R2", "P1", "2026-03-01", [{ name: "Haemoglobin", result: "11.2" }]),
    view("R1", "P1", "2026-01-01", [{ name: "HAEMOGLOBIN ", result: "9.8" }, { name: "ESR", result: "12", unit: "mm/hr" }]),
  ]);
  assert.equal(t.length, 1, "a test seen once is not a trend");
  assert.deepEqual(t[0].points.map((p) => p.value), [9.8, 11.2]);
  assert.equal(t[0].change, "up");
});

test("trends: a different unit is never mixed into the line", () => {
  const t = buildTrends([
    view("R1", "P1", "2026-01-01", [{ name: "Glucose", result: "90", unit: "mg/dL" }]),
    view("R2", "P1", "2026-02-01", [{ name: "Glucose", result: "95", unit: "mg/dL" }]),
    view("R3", "P1", "2026-03-01", [{ name: "Glucose", result: "5.4", unit: "mmol/L" }]),
  ]);
  assert.deepEqual(t[0].points.map((p) => p.raw), ["90", "95"]);
  assert.equal(t[0].skippedOtherUnit, 1);
});

test("follow-up: due after N days when the latest report needs attention; a newer report clears it", () => {
  const now = new Date("2026-03-10T09:00:00Z");
  const views = [
    view("R1", "P1", "2026-02-01", [{ name: "Hb", result: "9.8", severity: "yellow" }]),
    view("R2", "P2", "2026-01-01", [{ name: "Hb", result: "9.0", severity: "yellow" }]),
    view("R3", "P2", "2026-02-20", [{ name: "Hb", result: "12.5" }]), // came back, now in range
    view("R4", "P3", "2026-03-05", [{ name: "Hb", result: "8.9", severity: "orange" }]),
  ];
  const list = followUps(views, [patient("P1"), patient("P2"), patient("P3")], now, 28);
  assert.deepEqual(list.map((f) => f.patient.patient_id), ["P1", "P3"], "most overdue first; P2 cleared");
  assert.equal(list[0].dueDate, "2026-03-01");
  assert.equal(list[0].daysOverdue, 9);
  assert.equal(list[1].daysOverdue, -23, "not yet due");
  assert.deepEqual(list[0].flagged, [{ name: "Hb", result: "9.8", unit: "g/dL" }]);
});
