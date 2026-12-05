import { z } from "zod";

/**
 * Clinical urgency classification — decision SUPPORT for prioritising nurse review.
 * Not a diagnosis. Thresholds come only from clinician-approved rules stored in the
 * database; this codebase contains NO clinical thresholds.
 */

export const SEVERITIES = ["red", "orange", "yellow", "green", "grey"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Higher = more urgent. Grey is "cannot classify", not "least urgent". */
export const SEVERITY_RANK: Record<Severity, number> = { red: 4, orange: 3, yellow: 2, green: 1, grey: 0 };

export const RULE_STATUSES = ["draft", "approved", "retired"] as const;
export type RuleStatus = (typeof RULE_STATUSES)[number];

/**
 * A clinician-approved threshold rule for one analyte in one patient group.
 * Threshold semantics (inclusive):
 *   critical: value <= critical_low  OR value >= critical_high  → RED
 *   urgent:   value <= urgent_low    OR value >= urgent_high    → ORANGE
 */
export const clinicalRuleSchema = z
  .object({
    rule_id: z.string().min(1),
    version: z.number().int().positive(),
    analyte_code: z.string().min(1),
    /** Exact printed test names this rule applies to (validated mapping; compared case/space-insensitively). */
    test_names: z.array(z.string().min(1)).min(1),
    /** Units the thresholds are expressed in (compared case/space-insensitively). */
    units: z.array(z.string().min(1)).min(1),
    age_min_years: z.number().min(0).nullable(),
    age_max_years: z.number().min(0).nullable(),
    sex: z.enum(["female", "male"]).nullable(),
    critical_low: z.number().nullable(),
    critical_high: z.number().nullable(),
    urgent_low: z.number().nullable(),
    urgent_high: z.number().nullable(),
    escalation_instruction: z.string().nullable(),
    source: z.string().min(3),
    status: z.enum(RULE_STATUSES),
    approved_by_name: z.string().nullable(),
    approved_at: z.string().nullable(),
    effective_from: z.string(), // YYYY-MM-DD
    effective_to: z.string().nullable(), // exclusive
  })
  .superRefine((r, ctx) => {
    const lows = [r.critical_low, r.urgent_low];
    const highs = [r.urgent_high, r.critical_high];
    if (lows.every((v) => v === null) && highs.every((v) => v === null)) ctx.addIssue({ code: "custom", message: "Rule has no thresholds." });
    if (r.critical_low !== null && r.urgent_low !== null && r.critical_low > r.urgent_low) ctx.addIssue({ code: "custom", message: "critical_low must be ≤ urgent_low." });
    if (r.critical_high !== null && r.urgent_high !== null && r.critical_high < r.urgent_high) ctx.addIssue({ code: "custom", message: "critical_high must be ≥ urgent_high." });
    if (r.age_min_years !== null && r.age_max_years !== null && r.age_min_years > r.age_max_years) ctx.addIssue({ code: "custom", message: "Age range is inverted." });
    if (r.status === "approved" && (!r.approved_by_name || !r.approved_at)) ctx.addIssue({ code: "custom", message: "Approved rule lacks approver details." });
  });
export type ClinicalRule = z.infer<typeof clinicalRuleSchema>;

export interface PatientContext {
  age_years: number | null;
  sex: "female" | "male" | null;
}

export interface ResultClassification {
  test_name: string | null;
  result: string | null;
  unit: string | null;
  severity: Severity;
  label: string;
  reason: string;
  rule_id: string | null;
  rule_version: number | null;
  rule_source: string | null;
  escalation_instruction: string | null;
  reference_range: string | null;
  verified: boolean;
  /** Rules that matched the test name but were not applied, with why. */
  rules_not_applied: { rule_id: string; version: number; why: string }[];
  classified_at: string;
}

export interface ReportClassification {
  overall: Severity;
  headline: string;
  description: string;
  counts: Record<Severity, number>;
  results: ResultClassification[];
  /** Kept separate from urgency on purpose. */
  verification: { complete: boolean; warnings: string[] };
  /** Rules available when this snapshot was made (id@version), for audit. */
  ruleset: string[];
  thresholds_active: boolean;
  classified_at: string;
}

export interface ReportReview {
  review_id: string;
  report_id: string;
  reviewed_by_name: string;
  reviewed_at: string;
  severity_at_review: Severity;
  classification_at: string | null;
}
