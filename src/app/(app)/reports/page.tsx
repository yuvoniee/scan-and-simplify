import Link from "next/link";
import type { Metadata } from "next";
import { ChevronRight, ClipboardCheck, FileText, ScanLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { PageHeader } from "@/components/ui/page-header";
import { DemoBanner } from "@/components/layout/demo-banner";
import { SeverityBadge } from "@/components/clinical/severity";
import { OVERALL_TEXT } from "@/lib/clinical/engine";
import { bySeverityThenUpload, countBy, viewReport, type ReportView } from "@/lib/clinical/view";
import { SEVERITIES, type Severity } from "@/lib/clinical/types";
import { getStore } from "@/lib/store";
import { cn, formatDate, formatTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

const FILTERS = ["all", "needs_review", ...SEVERITIES] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {
  all: "All",
  needs_review: "Not yet reviewed",
  red: "Critical",
  orange: "Urgent",
  yellow: "Attention",
  green: "Within range",
  grey: "Unclassified",
};

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filter: Filter = (FILTERS as readonly string[]).includes(sp.urgency ?? "") ? (sp.urgency as Filter) : "all";
  const sort = sp.sort === "uploaded" ? "uploaded" : "urgency";

  const store = await getStore();
  const [reports, patients, rules] = await Promise.all([store.listReports(), store.listPatients(), store.getApprovedRules()]);
  const byId = new Map(patients.map((p) => [p.patient_id, p]));
  const views = reports.map((r) => viewReport(r, byId.get(r.patient_id), rules));
  const counts = countBy(views);

  let rows: ReportView[] = views.filter((v) =>
    filter === "all" ? true : filter === "needs_review" ? v.needsReview : v.classification.overall === (filter as Severity)
  );
  rows = [...rows].sort(sort === "urgency" ? bySeverityThenUpload : (a, b) => b.report.uploaded_at.localeCompare(a.report.uploaded_at));

  const href = (f: Filter, s = sort) => `/reports?${new URLSearchParams({ ...(f !== "all" ? { urgency: f } : {}), ...(s !== "urgency" ? { sort: s } : {}) })}`;
  const countFor = (f: Filter) => (f === "all" ? views.length : f === "needs_review" ? counts.notReviewed : counts[f as Severity]);

  return (
    <>
      <DemoBanner />
      <PageHeader eyebrow="Reports" title="Verified reports" description="Prioritise review by urgency. Urgency comes from approved rules and printed ranges — not from AI." />

      <nav aria-label="Filter by urgency" className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={href(f)}
            aria-current={filter === f ? "page" : undefined}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-medium",
              filter === f ? "border-teal-900 bg-teal-900 text-ivory" : "border-line bg-surface text-teal-900 hover:bg-sage-50"
            )}
          >
            {FILTER_LABEL[f]} <span className="tabular-nums opacity-70">{countFor(f)}</span>
          </Link>
        ))}
      </nav>
      <p className="mb-4 text-sm text-muted">
        Sorted by{" "}
        {sort === "urgency" ? (
          <>urgency · <Link className="font-medium text-teal-900 underline" href={href(filter, "uploaded")}>sort by upload time</Link></>
        ) : (
          <>upload time · <Link className="font-medium text-teal-900 underline" href={href(filter, "urgency")}>sort by urgency</Link></>
        )}
      </p>

      <Card className="overflow-hidden">
        {views.length === 0 ? (
          <EmptyState icon={FileText} title="No reports saved yet" description="Scan a report, verify it and link it to a patient." action={<Button asChild><Link href="/scan"><ScanLine /> Scan report</Link></Button>} />
        ) : rows.length === 0 ? (
          <EmptyState icon={FileText} title={`No ${FILTER_LABEL[filter].toLowerCase()} reports`} />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map(({ report: r, classification: c, needsReview, reviewed }) => (
              <li key={r.report_id}>
                <Link href={`/patients/${r.patient_id}/reports/${r.report_id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-sage-50 sm:px-6">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={c.overall} label={OVERALL_TEXT[c.overall].headline} />
                      <p className="font-medium text-teal-900">{byId.get(r.patient_id)?.full_name ?? r.patient_id}</p>
                      {needsReview ? <Badge tone="amber">Not yet reviewed</Badge> : reviewed ? <Badge><ClipboardCheck className="size-3" /> Reviewed</Badge> : null}
                      {!c.verification.complete && <Badge>Verification incomplete</Badge>}
                    </div>
                    <p className="mt-1 truncate text-sm text-muted">{r.document_type ?? "Medical report"} · {r.hospital_or_lab ?? "Lab not recorded"}</p>
                    <p className="mt-0.5 text-xs text-muted">Uploaded {formatDate(r.uploaded_at)}, {formatTime(r.uploaded_at)}</p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
