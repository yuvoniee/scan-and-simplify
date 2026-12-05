import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, FileX, Send, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DemoBanner } from "@/components/layout/demo-banner";
import { ClassifiedResultsTable, UrgencyCard, VerificationWarnings } from "@/components/clinical/severity";
import { ReviewPanel } from "@/components/clinical/review-panel";
import { SummaryPanel } from "@/components/summary/summary-panel";
import { checkSummary } from "@/lib/summary/validate";
import { summaryModel } from "@/lib/summary/generate";
import { ENABLED_LANGUAGES } from "@/lib/summary/produce";
import { viewReport } from "@/lib/clinical/view";
import { getStore } from "@/lib/store";
import { formatDate, formatTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Report" };

export default async function ReportDetailPage({ params }: { params: Promise<{ id: string; reportId: string }> }) {
  const { id, reportId } = await params;
  const store = await getStore();
  const [patient, report, rules, summaries] = await Promise.all([store.getPatient(id), store.getReport(reportId), store.getApprovedRules(), store.listSummaries(reportId)]);
  if (!patient || !report || report.patient_id !== patient.patient_id) notFound();
  const view = viewReport(report, patient, rules);
  const c = view.classification;
  const fileUrl = `/api/reports/${report.report_id}/file`;

  const meta: [string, string][] = [
    ["Hospital / lab", report.hospital_or_lab ?? "Not recorded"],
    ["Doctor", report.doctor_name ?? "Not recorded"],
    ["Report date (printed)", report.report_date_printed ?? "Not printed"],
    ["Uploaded", `${formatDate(report.uploaded_at)}, ${formatTime(report.uploaded_at)}`],
    ["Verified by", report.verified_by],
    ["Report ID", report.report_id],
  ];
  const printed = report.printed_patient;

  return (
    <>
      <DemoBanner />
      <Link href={`/patients/${patient.patient_id}`} className="mb-5 inline-flex h-10 items-center gap-2 text-sm font-medium text-teal-900 hover:underline">
        <ArrowLeft className="size-4" /> {patient.full_name}
      </Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl text-teal-900 sm:text-3xl">{report.document_type ?? "Medical report"}</h1>
        <Badge tone="success"><ShieldCheck className="size-3" /> Nurse verified</Badge>
        <Button asChild variant="outline" size="sm" className="ml-auto">
          <Link href={`/patients/${patient.patient_id}/reports/${report.report_id}/referral`}><Send /> Referral letter</Link>
        </Button>
      </div>

      <div className="mb-6 space-y-4">
        <UrgencyCard c={c} source={view.source} />
        {!c.thresholds_active && (
          <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">
            No clinician-approved critical or urgent thresholds are configured, so Critical and Urgent classification is
            inactive. Results are compared only with the ranges printed on the report.
          </p>
        )}
        <VerificationWarnings c={c} />
      </div>

      <Card className="mb-6">
        <CardHeader><CardTitle>Results</CardTitle></CardHeader>
        <CardContent>
          <ClassifiedResultsTable results={c.results} />
          <p className="mt-3 text-xs text-muted">
            Decision support for prioritising review only — not a diagnosis. Classification is rule-based; no AI decides urgency.
          </p>
          {report.extraction_notes.length > 0 && (
            <ul className="mt-3 list-disc pl-5 text-sm text-muted">{report.extraction_notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          )}
        </CardContent>
      </Card>

      <div className="mb-6">
        <ReviewPanel reportId={report.report_id} severity={c.overall} reviewed={view.reviewed} reviews={report.reviews} />
      </div>

      <div className="mb-6">
        <SummaryPanel
          model={summaryModel()}
          enabledLanguages={ENABLED_LANGUAGES}
          reportId={report.report_id}
          initial={summaries.map((s) => ({ ...s, warnings: s.status === "draft" ? checkSummary(s.content, s.facts, s.language) : [] }))}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader><CardTitle>Original document</CardTitle></CardHeader>
          <CardContent>
            {!report.file ? (
              <div className="flex flex-col items-center rounded-xl bg-sage-50 py-10 text-center text-sm text-muted">
                <FileX className="mb-2 size-6" /> Original file was not stored.
              </div>
            ) : report.file.mime === "application/pdf" ? (
              <object data={fileUrl} type="application/pdf" className="h-[70vh] w-full rounded-xl border border-line" aria-label="Original report">
                <a href={fileUrl} className="text-teal-900 underline">Open original PDF</a>
              </object>
            ) : (
              <a href={fileUrl} target="_blank" rel="noopener noreferrer" title="Open full size">
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL via redirect */}
                <img src={fileUrl} alt="Original report" className="max-h-[75vh] w-full rounded-xl border border-line bg-sage-50 object-contain" />
              </a>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Report details</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid gap-3">
              {meta.map(([k, v]) => (
                <div key={k} className="rounded-xl bg-sage-50 p-3">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="break-words text-sm font-medium text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs text-muted">
              Printed on report: {[printed.name, printed.age, printed.gender].filter(Boolean).join(" · ") || "no patient details"}
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
