import Link from "next/link";
import type { Metadata } from "next";
import { CalendarClock, ChevronRight, FileCheck2, FileScan, ScanLine, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/states";
import { StatCard } from "@/components/dashboard/stat-card";
import { DemoBanner } from "@/components/layout/demo-banner";
import { requireNurse } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { viewReport } from "@/lib/clinical/view";
import { isRuleInForce } from "@/lib/clinical/engine";
import { ClinicalReview } from "@/components/clinical/clinical-review";
import { formatDate, formatTime } from "@/lib/utils";
import { followUps } from "@/lib/clinical/follow-up";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

/** Greeting by the clinic's local time (servers run on UTC). */
function greeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata" }).format(now));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function DashboardPage() {
  const nurse = await requireNurse();
  const store = await getStore();
  const [patients, reports, rules] = await Promise.all([store.listPatients(), store.listReports(), store.getApprovedRules()]);
  const today = new Date().toDateString();
  const reportsToday = reports.filter((r) => new Date(r.uploaded_at).toDateString() === today).length;
  const recent = [...reports].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at)).slice(0, 6);
  const recentPatients = [...patients].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
  const byId = new Map(patients.map((p) => [p.patient_id, p]));
  const firstName = nurse.fullName.replace(/\(.*?\)/g, "").trim().split(/\s+/)[0];
  const views = reports.map((r) => viewReport(r, byId.get(r.patient_id), rules));
  const followUpDue = followUps(views, patients).filter((f) => f.daysOverdue >= 0).length;
  const thresholdsActive = rules.some((r) => isRuleInForce(r, new Date().toISOString().slice(0, 10)));

  return (
    <>
      <DemoBanner />
      <section className="brand relative mb-8 overflow-hidden rounded-2xl bg-teal-900 p-6 text-ivory sm:p-8">
        <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-500">{nurse.phcName}</p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl">{greeting()}, {firstName}</h1>
            <p className="mt-2 max-w-md text-teal-100/80">
              {reportsToday > 0 ? `${reportsToday} verified ${reportsToday === 1 ? "report" : "reports"} saved today.` : "No reports saved yet today."}
            </p>
          </div>
          <Button asChild variant="accent" size="lg" className="w-full md:w-auto">
            <Link href="/scan"><ScanLine /> Scan new report</Link>
          </Button>
        </div>
        <div aria-hidden className="absolute -right-20 -top-20 size-64 rounded-full border-[36px] border-teal-800/60" />
      </section>

      {followUpDue > 0 && (
        <Link href="/follow-up" className="mb-6 flex items-center gap-3 rounded-2xl border border-out-600/40 bg-out-25 px-4 py-3 text-out-800 hover:bg-out-50">
          <CalendarClock className="size-5 shrink-0" />
          <span className="flex-1 text-sm"><strong className="font-semibold">{followUpDue} {followUpDue === 1 ? "patient is" : "patients are"} due for a recheck.</strong> Call or send a reminder.</span>
          <ChevronRight className="size-4" />
        </Link>
      )}

      <ClinicalReview views={views} patientName={(id) => byId.get(id)?.full_name ?? id} thresholdsActive={thresholdsActive} />

      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Registered patients" value={patients.length} icon={Users} hint="At this PHC" />
        <StatCard label="Reports saved today" value={reportsToday} icon={FileScan} hint="Nurse verified" />
        <StatCard label="Verified reports" value={reports.length} icon={FileCheck2} tone="amber" hint="All time" />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <div>
              <CardTitle>Recently saved reports</CardTitle>
              <CardDescription>Verified and linked to a patient.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/reports">View all</Link></Button>
          </CardHeader>
          <CardContent className="px-2 sm:px-3">
            {recent.length === 0 ? (
              <EmptyState icon={FileScan} title="No reports yet" description="Scanned and verified reports will appear here." />
            ) : (
              <ul className="divide-y divide-line">
                {recent.map((r) => {
                  const p = byId.get(r.patient_id);
                  return (
                    <li key={r.report_id}>
                      <Link href={`/patients/${r.patient_id}/reports/${r.report_id}`} className="flex items-center gap-3 rounded-xl px-3 py-3.5 hover:bg-sage-50">
                        <Avatar name={p?.full_name ?? "?"} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-teal-900">{p?.full_name ?? r.patient_id}</p>
                          <p className="truncate text-sm text-muted">{r.document_type ?? "Medical report"} · {formatDate(r.uploaded_at)}, {formatTime(r.uploaded_at)}</p>
                        </div>
                        <ChevronRight className="size-4 text-muted" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Newly registered</CardTitle>
              <CardDescription>Latest patients</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/register"><UserPlus /> New</Link></Button>
          </CardHeader>
          <CardContent className="px-2 sm:px-3">
            {recentPatients.length === 0 ? (
              <EmptyState icon={Users} title="No patients yet" description="Registered patients will appear here." />
            ) : (
              <ul className="divide-y divide-line">
                {recentPatients.map((p) => (
                  <li key={p.patient_id}>
                    <Link href={`/patients/${p.patient_id}`} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-sage-50">
                      <Avatar name={p.full_name} className="size-9" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-teal-900">{p.full_name}</p>
                        <p className="font-mono text-xs text-muted">{p.patient_id}</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
