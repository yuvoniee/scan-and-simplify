import Link from "next/link";
import { ChevronRight, ClipboardList, CircleDashed } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { OVERALL_TEXT } from "@/lib/clinical/engine";
import { bySeverityThenUpload, countBy, type ReportView } from "@/lib/clinical/view";
import type { Severity } from "@/lib/clinical/types";
import { cn, formatDate, formatTime } from "@/lib/utils";
import { SEVERITY_STYLE, SeverityBadge } from "./severity";

export function ClinicalReview({
  views,
  patientName,
  thresholdsActive,
}: {
  views: ReportView[];
  patientName: (id: string) => string;
  thresholdsActive: boolean;
}) {
  const c = countBy(views);
  const tiles: { key: string; label: string; value: number; href: string; severity?: Severity; hint?: string }[] = [
    { key: "red", label: "Critical", value: c.red, href: "/reports?urgency=red", severity: "red", hint: thresholdsActive ? undefined : "Inactive — no approved thresholds" },
    { key: "orange", label: "Urgent", value: c.orange, href: "/reports?urgency=orange", severity: "orange", hint: thresholdsActive ? undefined : "Inactive — no approved thresholds" },
    { key: "yellow", label: "Attention", value: c.yellow, href: "/reports?urgency=yellow", severity: "yellow", hint: "Outside printed range" },
    { key: "review", label: "Not yet reviewed", value: c.notReviewed, href: "/reports?urgency=needs_review", hint: "Critical, urgent or attention" },
    { key: "verify", label: "Verification incomplete", value: c.verificationIncomplete, href: "/reports", hint: "Missing context or unverified" },
  ];
  const queue = views.filter((v) => v.needsReview).sort(bySeverityThenUpload).slice(0, 6);

  return (
    <Card className="mb-8">
      <CardHeader>
        <div>
          <CardTitle>Clinical review</CardTitle>
          <CardDescription>Counts from saved reports. Rule-based prioritisation — not a diagnosis.</CardDescription>
        </div>
        <Button asChild variant="ghost" size="sm"><Link href="/reports">All reports</Link></Button>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {tiles.map((t) => {
            const Icon = t.severity ? SEVERITY_STYLE[t.severity].icon : t.key === "review" ? ClipboardList : CircleDashed;
            return (
              <Link
                key={t.key}
                href={t.href}
                className={cn("rounded-xl border p-4 transition-colors hover:shadow-card", t.severity && t.value > 0 ? SEVERITY_STYLE[t.severity].card : "border-line bg-surface")}
              >
                <p className="flex items-center gap-1.5 text-sm font-medium"><Icon className="size-4" aria-hidden /> {t.label}</p>
                <p className="mt-2 font-display text-3xl tabular-nums">{t.value}</p>
                {t.hint && <p className="mt-0.5 text-xs opacity-75">{t.hint}</p>}
              </Link>
            );
          })}
        </div>
        {queue.length > 0 ? (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {queue.map(({ report: r, classification }) => (
              <li key={r.report_id}>
                <Link href={`/patients/${r.patient_id}/reports/${r.report_id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sage-50">
                  <SeverityBadge severity={classification.overall} label={OVERALL_TEXT[classification.overall].headline} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-teal-900">{patientName(r.patient_id)}</p>
                    <p className="truncate text-xs text-muted">{r.document_type ?? "Medical report"} · uploaded {formatDate(r.uploaded_at)}, {formatTime(r.uploaded_at)} · not yet reviewed</p>
                  </div>
                  <ChevronRight className="size-4 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-sage-50 px-4 py-3 text-sm text-muted">No reports are waiting for review.</p>
        )}
      </CardContent>
    </Card>
  );
}
