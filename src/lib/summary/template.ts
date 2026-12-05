/**
 * Deterministic, template-based English summary built ONLY from nurse-verified facts.
 * No AI involved: every value, unit, range and status comes straight from the report
 * and the rule-based classification. Never diagnoses or advises treatment.
 */
import type { FactResult, SummaryContent, SummaryFacts } from "./types";

export const TEMPLATE_MODEL = "template:en-v1";
export const isTemplateModel = (model: string) => model.startsWith("template:");

const STATUS: Record<FactResult["severity"], string> = {
  red: "met a clinic-approved CRITICAL limit — please see a health worker immediately",
  orange: "met a clinic-approved URGENT limit — please see a health worker soon",
  yellow: "is outside the range printed on the report",
  green: "is within the range printed on the report",
  grey: "could not be confirmed from the report",
};

function valueText(r: FactResult) {
  return r.result ? `${r.result}${r.unit ? ` ${r.unit}` : ""}` : "not recorded";
}
function rangeText(r: FactResult) {
  return r.reference_range ? `the printed range is ${r.reference_range}${r.unit && !r.reference_range.includes(r.unit) ? ` ${r.unit}` : ""}` : "no range was printed";
}
const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

export function buildTemplateSummary(f: SummaryFacts): SummaryContent {
  const who = f.patient_name ? `${f.patient_name}, this` : "This";
  const what = f.report_type ? `a ${f.report_type} report` : "a laboratory report (the report type was not printed)";
  const where = f.hospital_or_lab ? ` from ${f.hospital_or_lab}` : "";
  const when = f.report_date ? `, dated ${f.report_date}` : " (no report date was printed)";

  const attention = f.results.filter((r) => r.severity === "red" || r.severity === "orange" || r.severity === "yellow");
  const normal = f.results.filter((r) => r.severity === "green");
  const unconfirmed = f.results.filter((r) => r.severity === "grey");
  const urgent = attention.filter((r) => r.severity === "red" || r.severity === "orange");

  const findings = f.results.length
    ? `Your report lists ${f.results.length} test result${f.results.length === 1 ? "" : "s"}. ` +
      f.results.map((r) => `${r.test_name}: ${valueText(r)} (${rangeText(r)}).`).join(" ")
    : "No test results were recorded on this report.";

  const attentionText = attention.length
    ? attention.map((r) => `${r.test_name} is ${valueText(r)}; ${rangeText(r)}. This result ${STATUS[r.severity]}.`).join(" ") +
      (urgent.length ? "" : " A result outside the printed range needs to be checked by a health worker, but it does not by itself mean an emergency.")
    : "None of your results were outside the range printed on the report.";

  const normalText = normal.length
    ? `${list(normal.map((r) => `${r.test_name} (${valueText(r)})`))} ${normal.length === 1 ? "is" : "are"} within the range printed on the report. A result within range does not by itself mean you are in good health.`
    : "No results on this report could be confirmed as within the printed range.";

  const understanding = [
    "These results are only one part of your health picture.",
    attention.length ? "Please discuss the results that need attention with a qualified doctor or health worker." : "Please discuss your report with a qualified doctor or health worker at your next visit.",
    unconfirmed.length ? `Some information could not be confirmed from the report: ${list(unconfirmed.map((r) => `${r.test_name} (${r.reason.toLowerCase()})`))}.` : "",
    f.missing.some((m) => !f.results.some((r) => m.includes(r.test_name))) ? `Not printed on the report: ${list(f.missing.filter((m) => !f.results.some((r) => m.includes(r.test_name))))}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    overview: `${who} is ${what}${where}${when}. The results were checked by a nurse.`,
    findings,
    attention: attentionText,
    normal: normalText,
    understanding,
  };
}
