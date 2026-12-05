import "server-only";
import { viewReport } from "@/lib/clinical/view";
import { StoreError, type PatientStore } from "@/lib/store";
import { buildFacts } from "./facts";
import { SummaryGenerationError } from "./generate";
import { produceSummary, type ProducedSummary, type SummaryMode } from "./produce";
import { checkSummary, hasBlocking } from "./validate";
import { type Language, type ReportSummary, type SummaryContent, type SummaryWarning } from "./types";

/**
 * Produce a DRAFT for a verified report and save it (template, or AI with automatic
 * template fallback). The draft is never shared; only a nurse-approved revision may be.
 */
export async function generateDraftForReport(
  store: PatientStore,
  reportId: string,
  language: Language,
  mode: SummaryMode,
  signal?: AbortSignal
): Promise<{ summary: ReportSummary; warnings: SummaryWarning[]; fallback: ProducedSummary["fallback"] }> {
  const report = await store.getReport(reportId);
  if (!report) throw new StoreError("NOT_FOUND", "Report not found.");
  if (report.status !== "verified") throw new StoreError("NOT_VERIFIED", "Only nurse-verified reports can be summarised.");
  const [patient, rules] = await Promise.all([store.getPatient(report.patient_id), store.getApprovedRules()]);
  // Urgency comes from the stored deterministic classification (or today's rules if none was stored).
  const { classification } = viewReport(report, patient, rules);
  const facts = buildFacts(report, classification, patient?.full_name ?? null);

  const generated_at = new Date().toISOString();
  const produced = await produceSummary(facts, language, mode, signal);
  if (hasBlocking(produced.warnings)) {
    // Should never happen for the template; never save an invalid summary.
    throw new SummaryGenerationError("FAILED_SAFETY_CHECKS", "The summary failed safety checks and was not saved.", produced.warnings.filter((w) => w.blocking));
  }
  const summary = await store.createSummaryDraft({ report_id: report.report_id, patient_id: report.patient_id, language, content: produced.content, facts, model: produced.model, generated_at });
  return { summary, warnings: produced.warnings, fallback: produced.fallback };
}

/** Approve a draft. Safety warnings must be explicitly acknowledged by the nurse. */
export async function approveDraft(
  store: PatientStore,
  summaryId: string,
  content: SummaryContent,
  acknowledgeWarnings: boolean
): Promise<{ summary: ReportSummary } | { needsAcknowledgement: SummaryWarning[] } | { blocked: SummaryWarning[] }> {
  const draft = await store.getSummary(summaryId);
  if (!draft) throw new StoreError("NOT_FOUND", "Summary not found.");
  if (draft.status !== "draft") throw new StoreError("VALIDATION", "This summary is already approved. Edit it to create a new revision.");
  const warnings = checkSummary(content, draft.facts, draft.language);
  // Blocking issues can never be acknowledged away — the text must be fixed.
  if (hasBlocking(warnings)) return { blocked: warnings.filter((w) => w.blocking) };
  if (warnings.length && !acknowledgeWarnings) return { needsAcknowledgement: warnings };
  return { summary: await store.approveSummary(summaryId, content) };
}

/** Start a new draft revision from an approved summary (approved rows are never edited). */
export async function reviseApproved(store: PatientStore, summaryId: string): Promise<ReportSummary> {
  const s = await store.getSummary(summaryId);
  if (!s) throw new StoreError("NOT_FOUND", "Summary not found.");
  if (s.status !== "approved") throw new StoreError("VALIDATION", "Only approved summaries can be revised.");
  return store.createSummaryDraft({
    report_id: s.report_id,
    patient_id: s.patient_id,
    language: s.language,
    content: s.content,
    facts: s.facts,
    model: s.model,
    generated_at: s.generated_at,
  }, "revised");
}
