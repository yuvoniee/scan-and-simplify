import Link from "next/link";
import type { Metadata } from "next";
import { CalendarClock, ChevronRight, MessageCircle, Phone } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { PageHeader } from "@/components/ui/page-header";
import { SeverityBadge } from "@/components/clinical/severity";
import { OVERALL_TEXT } from "@/lib/clinical/engine";
import { FOLLOW_UP_DAYS, followUps } from "@/lib/clinical/follow-up";
import { viewReport } from "@/lib/clinical/view";
import { formatPhone } from "@/lib/patients/phone";
import { getStore } from "@/lib/store";
import { requireNurse } from "@/lib/auth";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Follow-up" };

/** Reminder text has no results or diagnosis: shared phones are common. */
function reminder(name: string, phc: string) {
  return `Namaste ${name}, this is a reminder from ${phc}. Please visit the health centre for a follow-up check of your recent test. Bring your previous report. Thank you.`;
}

export default async function FollowUpPage() {
  const nurse = await requireNurse();
  const store = await getStore();
  const [patients, reports, rules] = await Promise.all([store.listPatients(), store.listReports(), store.getApprovedRules()]);
  const byId = new Map(patients.map((p) => [p.patient_id, p]));
  const views = reports.map((r) => viewReport(r, byId.get(r.patient_id), rules));
  const list = followUps(views, patients);
  const due = list.filter((f) => f.daysOverdue >= 0);
  const upcoming = list.filter((f) => f.daysOverdue < 0);

  const Section = ({ title, items }: { title: string; items: typeof list }) =>
    items.length ? (
      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{title} ({items.length})</h2>
        <ul className="space-y-3">
          {items.map((f) => {
            const p = f.patient;
            const r = f.latest.report;
            return (
              <li key={p.patient_id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <Avatar name={p.full_name} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/patients/${p.patient_id}`} className="font-medium text-teal-900 hover:underline">{p.full_name}</Link>
                      <p className="text-sm text-muted">
                        {r.document_type ?? "Report"} of {formatDate(r.report_date ?? r.uploaded_at)} · {f.flagged.map((x) => `${x.name} ${x.result}${x.unit ? " " + x.unit : ""}`).join(", ")}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={f.latest.classification.overall} label={OVERALL_TEXT[f.latest.classification.overall].headline} />
                        <Badge tone={f.daysOverdue > 0 ? "amber" : "neutral"}>
                          <CalendarClock className="size-3" />
                          {f.daysOverdue > 0 ? `${f.daysOverdue} days overdue` : f.daysOverdue === 0 ? "Due today" : `Due ${formatDate(f.dueDate)}`}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                      {p.phone ? (
                        <>
                          <Button asChild size="sm" variant="outline"><a href={`tel:+91${p.phone}`}><Phone /> Call {formatPhone(p.phone)}</a></Button>
                          <Button asChild size="sm" variant="outline">
                            <a href={`https://wa.me/91${p.phone}?text=${encodeURIComponent(reminder(p.full_name.split(" ")[0], nurse.phcName))}`} target="_blank" rel="noopener noreferrer">
                              <MessageCircle /> WhatsApp reminder
                            </a>
                          </Button>
                        </>
                      ) : (
                        <span className="text-sm text-muted">No phone recorded — remind at next visit or through the ASHA.</span>
                      )}
                      <Button asChild size="sm" variant="ghost"><Link href={`/patients/${p.patient_id}/reports/${r.report_id}`}>Report <ChevronRight /></Link></Button>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>
    ) : null;

  return (
    <>
      <PageHeader
        eyebrow="Follow-up"
        title="Patients to recheck"
        description={`Patients whose latest report has results outside the printed range, due ${FOLLOW_UP_DAYS} days after that report. A newer report removes them from this list. This is a reminder list, not a diagnosis.`}
      />
      {list.length === 0 ? (
        <Card><EmptyState icon={CalendarClock} title="No follow-ups" description="No patient's latest report has results needing a recheck." /></Card>
      ) : (
        <>
          <Section title="Due now" items={due} />
          <Section title="Coming up" items={upcoming} />
          <p className="text-xs text-muted">The WhatsApp reminder contains no test results, because family members often share phones. It opens WhatsApp on your phone; nothing is sent until you press send.</p>
        </>
      )}
    </>
  );
}
