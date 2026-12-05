/**
 * Deterministic clinical urgency rules engine. No AI. No built-in thresholds.
 *
 * Per result, precedence: RED > ORANGE > YELLOW > GREEN; GREY whenever the result
 * cannot be reliably classified. RED/ORANGE come ONLY from approved, effective rules
 * whose test name, unit, age and sex all apply. YELLOW/GREEN come only from the
 * reference range printed on the report.
 */
import { checkReferenceRange, normaliseUnit, parseResult } from "@/lib/reference-range";
import {
  SEVERITY_RANK,
  type ClinicalRule,
  type PatientContext,
  type ReportClassification,
  type ResultClassification,
  type Severity,
} from "./types";

export const SEVERITY_LABEL: Record<Severity, string> = {
  red: "Critical",
  orange: "Urgent",
  yellow: "Outside range",
  green: "Within range",
  grey: "Unclassified",
};

export const OVERALL_TEXT: Record<Severity, { headline: string; description: string }> = {
  red: { headline: "CRITICAL", description: "Immediate clinical assessment required — follow the PHC escalation protocol." },
  orange: { headline: "URGENT", description: "Prompt clinical review required." },
  yellow: { headline: "ATTENTION", description: "One or more results are outside the reference range printed on the report." },
  green: { headline: "WITHIN RANGE", description: "All classifiable results are within the printed reference ranges. This does not mean the patient is healthy." },
  grey: { headline: "UNCLASSIFIED", description: "Insufficient information to classify these results." },
};

export function maxSeverity(a: Severity, b: Severity): Severity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Approved and in force on `on` (YYYY-MM-DD). Draft, retired and expired rules never apply. */
export function isRuleInForce(rule: ClinicalRule, on: string): boolean {
  if (rule.status !== "approved" || !rule.approved_at || !rule.approved_by_name) return false;
  if (rule.effective_from > on) return false;
  if (rule.effective_to !== null && rule.effective_to <= on) return false;
  return true;
}

type Test = { test_name: string | null; result: string | null; unit: string | null; reference_range: string | null; confidence: "clear" | "uncertain" };

export function classifyResult(
  test: Test,
  ctx: PatientContext,
  rules: ClinicalRule[],
  opts: { verified: boolean; now?: Date }
): ResultClassification {
  const now = opts.now ?? new Date();
  const on = now.toISOString().slice(0, 10);
  const verified = opts.verified && test.confidence === "clear";
  const base = {
    test_name: test.test_name,
    result: test.result,
    unit: test.unit,
    reference_range: test.reference_range,
    verified,
    rule_id: null,
    rule_version: null,
    rule_source: null,
    escalation_instruction: null,
    rules_not_applied: [] as ResultClassification["rules_not_applied"],
    classified_at: now.toISOString(),
  };
  const grey = (reason: string): ResultClassification => ({ ...base, severity: "grey", label: SEVERITY_LABEL.grey, reason });

  if (!verified) return grey("Not verified by a nurse");
  if (!test.result) return grey("No result");
  const value = parseResult(test.result, test.unit);
  if (value === null) return grey("Result is not a single number");

  // ---- Approved threshold rules (RED / ORANGE) ----
  let best: { severity: Severity; rule: ClinicalRule; reason: string } | null = null;
  if (test.test_name) {
    const name = normName(test.test_name);
    for (const rule of rules) {
      if (!rule.test_names.some((n) => normName(n) === name)) continue;
      const skip = (why: string) => base.rules_not_applied.push({ rule_id: rule.rule_id, version: rule.version, why });
      if (!isRuleInForce(rule, on)) {
        skip(rule.status !== "approved" ? `Rule is ${rule.status}` : "Rule not in force on this date");
        continue;
      }
      if (!test.unit || !rule.units.some((u) => normaliseUnit(u) === normaliseUnit(test.unit))) {
        skip(test.unit ? `Unit "${test.unit}" does not match the rule` : "Result has no unit");
        continue;
      }
      if (rule.age_min_years !== null || rule.age_max_years !== null) {
        if (ctx.age_years === null) {
          skip("Patient age unknown");
          continue;
        }
        if ((rule.age_min_years !== null && ctx.age_years < rule.age_min_years) || (rule.age_max_years !== null && ctx.age_years > rule.age_max_years)) {
          skip("Rule is for a different age group");
          continue;
        }
      }
      if (rule.sex !== null) {
        if (ctx.sex === null) {
          skip("Patient sex not recorded");
          continue;
        }
        if (ctx.sex !== rule.sex) {
          skip("Rule is for a different sex");
          continue;
        }
      }
      const u = test.unit;
      let hit: { severity: Severity; reason: string } | null = null;
      if (rule.critical_low !== null && value <= rule.critical_low) hit = { severity: "red", reason: `${value} ${u} is at or below the critical limit ${rule.critical_low}` };
      else if (rule.critical_high !== null && value >= rule.critical_high) hit = { severity: "red", reason: `${value} ${u} is at or above the critical limit ${rule.critical_high}` };
      else if (rule.urgent_low !== null && value <= rule.urgent_low) hit = { severity: "orange", reason: `${value} ${u} is at or below the urgent limit ${rule.urgent_low}` };
      else if (rule.urgent_high !== null && value >= rule.urgent_high) hit = { severity: "orange", reason: `${value} ${u} is at or above the urgent limit ${rule.urgent_high}` };
      if (hit && (!best || SEVERITY_RANK[hit.severity] > SEVERITY_RANK[best.severity])) best = { ...hit, rule };
    }
  }
  if (best) {
    return {
      ...base,
      severity: best.severity,
      label: SEVERITY_LABEL[best.severity],
      reason: `${best.reason} (rule ${best.rule.rule_id} v${best.rule.version})`,
      rule_id: best.rule.rule_id,
      rule_version: best.rule.version,
      rule_source: best.rule.source,
      escalation_instruction: best.severity === "red" || best.severity === "orange" ? best.rule.escalation_instruction : null,
    };
  }

  // ---- Printed reference range (YELLOW / GREEN), never GREEN by default ----
  const rc = checkReferenceRange(test);
  if (rc.status === "within") return { ...base, severity: "green", label: SEVERITY_LABEL.green, reason: "Within the range printed on the report" };
  if (rc.status === "outside") return { ...base, severity: "yellow", label: SEVERITY_LABEL.yellow, reason: "Outside the range printed on the report" };
  return grey(rc.reason);
}

export function classifyReport(
  tests: Test[],
  ctx: PatientContext,
  rules: ClinicalRule[],
  opts: { reportVerified: boolean; now?: Date }
): ReportClassification {
  const now = opts.now ?? new Date();
  const results = tests.map((t) => classifyResult(t, ctx, rules, { verified: opts.reportVerified, now }));
  const counts: Record<Severity, number> = { red: 0, orange: 0, yellow: 0, green: 0, grey: 0 };
  for (const r of results) counts[r.severity]++;

  // Highest severity among classifiable results; GREY only if nothing could be classified.
  const overall: Severity = results.filter((r) => r.severity !== "grey").reduce<Severity>((acc, r) => maxSeverity(acc, r.severity), "grey");

  const warnings: string[] = [];
  if (!opts.reportVerified) warnings.push("The report has not been verified by a nurse.");
  const uncertain = tests.filter((t) => t.confidence !== "clear").length;
  if (uncertain) warnings.push(`${uncertain} result${uncertain === 1 ? " is" : "s are"} still uncertain.`);
  const ctxMissing = new Set(results.flatMap((r) => r.rules_not_applied.map((x) => x.why)).filter((w) => /unknown|not recorded/.test(w)));
  for (const w of ctxMissing) warnings.push(`Some thresholds were not applied: ${w.toLowerCase()}.`);

  const in_force = rules.filter((r) => isRuleInForce(r, now.toISOString().slice(0, 10)));
  return {
    overall,
    ...OVERALL_TEXT[overall],
    counts,
    results,
    verification: { complete: warnings.length === 0, warnings },
    ruleset: in_force.map((r) => `${r.rule_id}@${r.version}`),
    thresholds_active: in_force.length > 0,
    classified_at: now.toISOString(),
  };
}

/**
 * Historical preservation: a stored snapshot is always shown as-is. Only reports with
 * no snapshot (e.g. imported before this feature) are classified live, and flagged.
 */
export function resolveReportClassification(
  stored: ReportClassification | null,
  compute: () => ReportClassification
): { classification: ReportClassification; source: "snapshot" | "computed_now" } {
  return stored ? { classification: stored, source: "snapshot" } : { classification: compute(), source: "computed_now" };
}

/** Only clinical administrators may manage rules (also enforced by RLS in the database). */
export function canManageClinicalRules(profile: { role: string; is_active: boolean } | null): boolean {
  return !!profile && profile.is_active && profile.role === "clinical_admin";
}
