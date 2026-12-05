import { test } from "node:test";
import assert from "node:assert/strict";
import { canManageClinicalRules, classifyReport, classifyResult, isRuleInForce, resolveReportClassification } from "../src/lib/clinical/engine";
import { clinicalRuleSchema, type ClinicalRule, type PatientContext } from "../src/lib/clinical/types";
import { fixtureRule, fixtureTest } from "./fixtures/nonclinical-rules";

// All thresholds below are NON-CLINICAL fixtures (see tests/fixtures/nonclinical-rules.ts).
const NOW = new Date("2026-11-23T10:00:00Z");
const adult: PatientContext = { age_years: 40, sex: "female" };
const rules = [fixtureRule()];
const cls = (result: string | null, over = {}, ctx: PatientContext = adult, rs: ClinicalRule[] = rules, verified = true) =>
  classifyResult(fixtureTest(result, over), ctx, rs, { verified, now: NOW });

test("1. within printed reference range → GREEN with reason", () => {
  const r = cls("50");
  assert.equal(r.severity, "green");
  assert.match(r.reason, /Within the range printed/);
  assert.equal(r.reference_range, "30 - 70");
  assert.equal(r.unit, "fx/L");
  assert.equal(r.verified, true);
  assert.equal(r.classified_at, NOW.toISOString());
});

test("2. outside printed range but no threshold met → YELLOW", () => {
  assert.equal(cls("75").severity, "yellow");
  assert.equal(cls("25").severity, "yellow");
});

test("3. critical threshold matched → RED with rule id, source and escalation", () => {
  for (const v of ["95", "90", "5", "10"]) {
    const r = cls(v);
    assert.equal(r.severity, "red", v);
    assert.equal(r.rule_id, "NONCLINICAL-FIXTURE-A");
    assert.equal(r.rule_version, 1);
    assert.equal(r.rule_source, "Non-clinical unit-test fixture");
    assert.equal(r.escalation_instruction, "NON-CLINICAL FIXTURE escalation text");
  }
});

test("4. urgent threshold matched → ORANGE", () => {
  assert.equal(cls("85").severity, "orange");
  assert.equal(cls("15").severity, "orange");
  assert.match(cls("85").reason, /urgent limit 80/);
});

test("5. missing reference range → GREY (no rule hit), never GREEN by default", () => {
  const r = cls("50", { reference_range: null });
  assert.equal(r.severity, "grey");
  assert.match(r.reason, /No printed range/);
  // A threshold hit still applies without a printed range.
  assert.equal(cls("95", { reference_range: null }).severity, "red");
});

test("6. incompatible units → rule not applied, no comparison", () => {
  const r = cls("95", { unit: "mg/dL", reference_range: "30 - 70 fx/L" });
  assert.equal(r.severity, "grey"); // printed range unit also differs
  assert.ok(r.rules_not_applied.some((x) => /does not match/.test(x.why)));
  assert.equal(cls("95", { unit: null }).rules_not_applied[0].why, "Result has no unit");
});

test("7. missing patient context → context-dependent rule not applied + warning", () => {
  const aged = [fixtureRule({ age_min_years: 18, age_max_years: 65 })];
  const r = cls("95", {}, { age_years: null, sex: "female" }, aged);
  assert.equal(r.severity, "yellow"); // falls back to printed range only
  assert.equal(r.rules_not_applied[0].why, "Patient age unknown");
  const sexed = [fixtureRule({ sex: "male" })];
  assert.equal(cls("95", {}, { age_years: 40, sex: null }, sexed).rules_not_applied[0].why, "Patient sex not recorded");
  assert.equal(cls("95", {}, { age_years: 40, sex: "female" }, sexed).rules_not_applied[0].why, "Rule is for a different sex");
  assert.equal(cls("95", {}, { age_years: 70, sex: "female" }, aged).rules_not_applied[0].why, "Rule is for a different age group");
  const rep = classifyReport([fixtureTest("95")], { age_years: null, sex: null }, aged, { reportVerified: true, now: NOW });
  assert.equal(rep.verification.complete, false);
  assert.ok(rep.verification.warnings.some((w) => /age unknown/.test(w)));
});

test("8. unverified result → GREY even if it would be critical", () => {
  assert.equal(cls("95", { confidence: "uncertain" }).severity, "grey");
  const r = cls("95", {}, adult, rules, false);
  assert.equal(r.severity, "grey");
  assert.equal(r.verified, false);
  assert.match(r.reason, /Not verified/);
});

test("9 & 10. multiple severities → overall is the highest (ORANGE beats YELLOW and GREEN)", () => {
  const rep = classifyReport([fixtureTest("75"), fixtureTest("50"), fixtureTest("85")], adult, rules, { reportVerified: true, now: NOW });
  assert.deepEqual(rep.results.map((r) => r.severity), ["yellow", "green", "orange"]);
  assert.equal(rep.overall, "orange");
  assert.equal(rep.headline, "URGENT");
  assert.deepEqual(rep.counts, { red: 0, orange: 1, yellow: 1, green: 1, grey: 0 });
  assert.equal(classifyReport([fixtureTest("50"), fixtureTest("60")], adult, rules, { reportVerified: true, now: NOW }).overall, "green");
  assert.equal(classifyReport([fixtureTest("50"), fixtureTest("95")], adult, rules, { reportVerified: true, now: NOW }).overall, "red");
  // Nothing classifiable → GREY
  assert.equal(classifyReport([fixtureTest(null), fixtureTest("Negative")], adult, rules, { reportVerified: true, now: NOW }).overall, "grey");
  // Grey results don't pull a GREEN report down, and don't hide anything either.
  const mixed = classifyReport([fixtureTest("50"), fixtureTest(null)], adult, rules, { reportVerified: true, now: NOW });
  assert.equal(mixed.overall, "green");
  assert.equal(mixed.counts.grey, 1);
});

test("11. uncertain + critical results: RED overall, uncertain still shown, verification incomplete (separate field)", () => {
  const rep = classifyReport([fixtureTest("95"), fixtureTest("50", { confidence: "uncertain" })], adult, rules, { reportVerified: true, now: NOW });
  assert.equal(rep.overall, "red");
  assert.equal(rep.results.length, 2);
  assert.equal(rep.results[1].severity, "grey");
  assert.equal(rep.verification.complete, false);
  assert.ok(rep.verification.warnings.some((w) => /uncertain/.test(w)));
});

test("12. no approved thresholds → RED/ORANGE inactive, printed range only", () => {
  const rep = classifyReport([fixtureTest("95"), fixtureTest("5"), fixtureTest("50")], adult, [], { reportVerified: true, now: NOW });
  assert.deepEqual(rep.results.map((r) => r.severity), ["yellow", "yellow", "green"]);
  assert.equal(rep.thresholds_active, false);
  assert.deepEqual(rep.ruleset, []);
});

test("13. draft, retired, not-yet-effective and expired rules never apply", () => {
  const cases = [
    fixtureRule({ status: "draft", approved_by_name: null, approved_at: null }),
    fixtureRule({ status: "retired" }),
    fixtureRule({ effective_from: "2027-01-01" }),
    fixtureRule({ effective_to: "2026-11-23" }), // exclusive end → expired today
  ];
  for (const r of cases) {
    assert.equal(isRuleInForce(r, "2026-11-23"), false);
    assert.equal(cls("95", {}, adult, [r]).severity, "yellow");
  }
  assert.equal(isRuleInForce(fixtureRule({ effective_to: "2026-11-24" }), "2026-11-23"), true);
});

test("14. historical classification preserved when rules change later", () => {
  const original = classifyReport([fixtureTest("85")], adult, rules, { reportVerified: true, now: NOW });
  assert.equal(original.overall, "orange");
  // Rules later tightened (v2) — the stored snapshot must not change.
  const v2 = [fixtureRule({ version: 2, critical_high: 84 })];
  const shown = resolveReportClassification(original, () => classifyReport([fixtureTest("85")], adult, v2, { reportVerified: true }));
  assert.equal(shown.source, "snapshot");
  assert.equal(shown.classification.overall, "orange");
  assert.deepEqual(shown.classification.ruleset, ["NONCLINICAL-FIXTURE-A@1"]);
  // Only a report with NO snapshot is classified with current rules, and it is flagged.
  const live = resolveReportClassification(null, () => classifyReport([fixtureTest("85")], adult, v2, { reportVerified: true }));
  assert.equal(live.source, "computed_now");
  assert.equal(live.classification.overall, "red");
});

test("15. only active clinical administrators may manage rules (app-side check; DB enforces via RLS)", () => {
  assert.equal(canManageClinicalRules(null), false);
  assert.equal(canManageClinicalRules({ role: "nurse", is_active: true }), false);
  assert.equal(canManageClinicalRules({ role: "clinical_admin", is_active: false }), false);
  assert.equal(canManageClinicalRules({ role: "clinical_admin", is_active: true }), true);
});

test("rule schema rejects incoherent or unapproved-looking rules", () => {
  assert.equal(clinicalRuleSchema.safeParse(fixtureRule()).success, true);
  assert.equal(clinicalRuleSchema.safeParse(fixtureRule({ critical_low: 30, urgent_low: 20 })).success, false);
  assert.equal(clinicalRuleSchema.safeParse(fixtureRule({ critical_low: null, critical_high: null, urgent_low: null, urgent_high: null })).success, false);
  assert.equal(clinicalRuleSchema.safeParse(fixtureRule({ approved_by_name: null })).success, false);
});
