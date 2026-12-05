/**
 * ⚠️ NON-CLINICAL TEST FIXTURES ⚠️
 * These rules use a made-up analyte ("Fixture Analyte"), a made-up unit ("fx/L") and
 * arbitrary numbers. They exist ONLY to exercise the rules engine. They are NOT medical
 * thresholds and must never be loaded into a real database.
 */
import type { ClinicalRule } from "../../src/lib/clinical/types";

export const FIXTURE_TEST_NAME = "Fixture Analyte";
export const FIXTURE_UNIT = "fx/L";

export function fixtureRule(over: Partial<ClinicalRule> = {}): ClinicalRule {
  return {
    rule_id: "NONCLINICAL-FIXTURE-A",
    version: 1,
    analyte_code: "NONCLINICAL-A",
    test_names: [FIXTURE_TEST_NAME],
    units: [FIXTURE_UNIT],
    age_min_years: null,
    age_max_years: null,
    sex: null,
    critical_low: 10,
    critical_high: 90,
    urgent_low: 20,
    urgent_high: 80,
    escalation_instruction: "NON-CLINICAL FIXTURE escalation text",
    source: "Non-clinical unit-test fixture",
    status: "approved",
    approved_by_name: "Fixture Approver",
    approved_at: "2026-01-01T00:00:00Z",
    effective_from: "2026-01-01",
    effective_to: null,
    ...over,
  };
}

/** Fixture test row; printed range defaults to 30 - 70 (also arbitrary). */
export function fixtureTest(result: string | null, over: Partial<{ test_name: string | null; unit: string | null; reference_range: string | null; confidence: "clear" | "uncertain" }> = {}) {
  return { test_name: FIXTURE_TEST_NAME, result, unit: FIXTURE_UNIT, reference_range: "30 - 70", confidence: "clear" as const, source_text: null, ...over };
}
