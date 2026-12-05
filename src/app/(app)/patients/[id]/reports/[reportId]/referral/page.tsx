import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { requireNurse } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { viewReport } from "@/lib/clinical/view";
import { SEVERITY_LABEL } from "@/lib/clinical/engine";
import { patientAge, GENDER_LABEL } from "@/lib/patients/types";
import { formatPhone } from "@/lib/patients/phone";
import { formatDate } from "@/lib/utils";
import { ReferralForm } from "./referral-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Referral letter" };

export default async function ReferralPage({ params }: { params: Promise<{ id: string; reportId: string }> }) {
  const { id, reportId } = await params;
  const nurse = await requireNurse();
  const store = await getStore();
  const [patient, report, rules] = await Promise.all([store.getPatient(id), store.getReport(reportId), store.getApprovedRules()]);
  if (!patient || !report || report.patient_id !== patient.patient_id) notFound();
  const c = viewReport(report, patient, rules).classification;
  const age = patientAge(patient);
  const flagged = c.results.filter((r) => ["red", "orange", "yellow"].includes(r.severity));

  return (
    <>
      <Link href={`/patients/${patient.patient_id}/reports/${report.report_id}`} className="mb-5 inline-flex h-10 items-center gap-2 text-sm font-medium text-teal-900 hover:underline print:hidden">
        <ArrowLeft className="size-4" /> Back to report
      </Link>
      <ReferralForm
        defaultReason={flagged.length ? `Results outside the printed reference range: ${flagged.map((r) => `${r.test_name ?? "test"} ${r.result ?? ""}${r.unit ? " " + r.unit : ""}`.trim()).join(", ")}.` : ""}
      >
        {/* Fixed part of the letter: from verified data only. */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="font-display text-2xl text-teal-900">Referral note</p>
            <p className="text-sm text-muted">From {nurse.phcName}</p>
          </div>
          <p className="text-sm text-muted">Date: {formatDate(new Date().toISOString())}</p>
        </header>

        <section className="grid gap-x-6 gap-y-2 py-4 text-sm sm:grid-cols-2">
          {([
            ["Patient", patient.full_name],
            ["Patient ID", patient.patient_id],
            ["Age / sex", [age !== null ? `${age} y` : null, patient.gender ? GENDER_LABEL[patient.gender] : null].filter(Boolean).join(" · ") || "Not recorded"],
            ["Phone", formatPhone(patient.phone)],
            ["Address", patient.address ?? "Not recorded"],
            ["Report", `${report.document_type ?? "Lab report"}, ${report.hospital_or_lab ?? "lab not recorded"}, dated ${report.report_date_printed ?? "—"}`],
          ] as const).map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-medium text-ink">{v}</dd>
            </div>
          ))}
        </section>

        <section className="py-2">
          <h2 className="mb-2 text-sm font-semibold text-teal-900">Verified results</h2>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th className="py-1.5 pr-2">Test</th><th className="py-1.5 pr-2">Result</th><th className="py-1.5 pr-2">Printed range</th><th className="py-1.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {c.results.map((r, i) => (
                <tr key={i} className="border-b border-line/70">
                  <td className="py-1.5 pr-2">{r.test_name ?? "—"}</td>
                  <td className="py-1.5 pr-2 tabular-nums font-medium">{r.result ?? "—"} {r.unit ?? ""}</td>
                  <td className="py-1.5 pr-2 tabular-nums">{r.reference_range ?? "Not printed"}</td>
                  <td className="py-1.5">{SEVERITY_LABEL[r.severity]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">
            Values copied from the original lab report and checked against it by {report.verified_by} on {formatDate(report.verified_at)}.
            Status compares each value only with the range printed on that report; it is not a diagnosis.
          </p>
        </section>
      </ReferralForm>
    </>
  );
}
