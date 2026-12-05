import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  FileText,
  Fingerprint,
  MapPin,
  Pencil,
  Phone,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { DemoBanner } from "@/components/layout/demo-banner";
import { patientSubtitle } from "@/components/patients/patient-card";
import { formatPhone } from "@/lib/patients/phone";
import { getStore } from "@/lib/store";
import { viewReport } from "@/lib/clinical/view";
import { KeyResults, SeverityBadge } from "@/components/clinical/severity";
import { DeletePatientButton } from "@/components/patients/delete-patient";
import { OVERALL_TEXT } from "@/lib/clinical/engine";
import { formatDate } from "@/lib/utils";
import { buildTrends } from "@/lib/clinical/trends";
import { TrendsCard } from "@/components/clinical/trends";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const p = await (await getStore()).getPatient(id);
  return { title: p?.full_name ?? "Patient not found" };
}

export default async function PatientProfilePage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const store = await getStore();
  const patient = await store.getPatient(id);
  if (!patient) notFound();
  const [reports, rules] = await Promise.all([store.listReports(id), store.getApprovedRules()]);
  const views = reports.map((r) => viewReport(r, patient, rules));
  const needReview = views.filter((v) => v.needsReview).length;
  const trends = buildTrends(views);

  const details = [
    { icon: Fingerprint, label: "Patient ID", value: patient.patient_id, mono: true },
    { icon: Phone, label: "Phone", value: formatPhone(patient.phone) },
    { icon: MapPin, label: "Address", value: patient.address ?? "Not recorded" },
    { icon: CalendarPlus, label: "Registered", value: formatDate(patient.created_at) },
  ];

  return (
    <>
      <DemoBanner />
      <Link href="/patients" className="mb-5 inline-flex h-10 items-center gap-2 text-sm font-medium text-teal-900 hover:underline">
        <ArrowLeft className="size-4" /> Patient register
      </Link>

      {(sp.registered || sp.saved) && (
        <div role="status" className="mb-5 flex items-start gap-3 rounded-xl border border-teal-700/20 bg-sage-100 px-4 py-3 text-sm text-teal-900">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <p>
            {sp.saved
              ? `Verified report ${sp.saved} saved to this patient's record.`
              : `Patient registered with ID ${patient.patient_id}.`}
          </p>
        </div>
      )}

      <Card className="mb-6 p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar name={patient.full_name} className="size-16 text-lg" />
            <div>
              <h1 className="font-display text-2xl text-teal-900 sm:text-3xl">{patient.full_name}</h1>
              <p className="mt-0.5 text-muted">{patientSubtitle(patient)}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href={`/patients/${patient.patient_id}/edit`}><Pencil /> Edit details</Link></Button>
            <Button asChild><Link href="/scan"><ScanLine /> Scan report</Link></Button>
            <DeletePatientButton
              patientId={patient.patient_id}
              patientName={patient.full_name}
              reportCount={reports.length}
              documentCount={reports.filter((r) => r.file).length}
            />
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-1 gap-3 border-t border-line pt-5 sm:grid-cols-2 lg:grid-cols-4">
          {details.map((d) => (
            <div key={d.label} className="flex items-start gap-3 rounded-xl bg-sage-50 p-3">
              <d.icon className="mt-0.5 size-4 shrink-0 text-teal-700" />
              <div className="min-w-0">
                <dt className="text-xs text-muted">{d.label}</dt>
                <dd className={`break-words text-sm font-medium text-ink ${d.mono ? "font-mono" : ""}`}>{d.value}</dd>
              </div>
            </div>
          ))}
        </dl>
      </Card>

      <TrendsCard series={trends} />

      <Card>
        <CardHeader>
          <CardTitle>Medical reports</CardTitle>
          <div className="flex flex-wrap gap-2">
            {needReview > 0 && <Badge tone="amber">{needReview} need{needReview === 1 ? "s" : ""} review</Badge>}
            <Badge>{reports.length} {reports.length === 1 ? "report" : "reports"}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {reports.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No reports yet"
              description="Verified reports linked to this patient will appear here."
              action={<Button asChild variant="secondary"><Link href="/scan"><ScanLine /> Scan a report</Link></Button>}
            />
          ) : (
            <ol className="relative space-y-4 border-l border-line pl-6">
              {views.map(({ report: r, classification: c, needsReview, reviewed }) => (
                <li key={r.report_id} className="relative">
                  <span className="absolute -left-[31px] top-5 size-3 rounded-full bg-teal-900 ring-4 ring-surface" />
                  <div className="rounded-xl border border-line p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-teal-900">{r.document_type ?? "Medical report"}</p>
                        <p className="text-sm text-muted">{r.hospital_or_lab ?? "Hospital / lab not recorded"}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={c.overall} label={OVERALL_TEXT[c.overall].headline} />
                        <Badge tone="success"><ShieldCheck className="size-3" /> Nurse verified</Badge>
                        {needsReview ? <Badge tone="amber">Needs review</Badge> : reviewed ? <Badge>Reviewed</Badge> : null}
                      </div>
                    </div>
                    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                      <span>Report date: {r.report_date ? formatDate(r.report_date) : r.report_date_printed ?? "not printed"}</span>
                      <span>Uploaded: {formatDate(r.uploaded_at)}</span>
                    </p>
                    <div className="mt-3">
                      <KeyResults results={c.results} />
                    </div>
                    <Button asChild variant="ghost" size="sm" className="mt-2">
                      <Link href={`/patients/${patient.patient_id}/reports/${r.report_id}`}>Open report <ChevronRight /></Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </>
  );
}
