import Link from "next/link";
import type { Metadata } from "next";
import { CheckCircle2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PatientRegister } from "@/components/patients/patient-register";
import { getStore } from "@/lib/store";

export const metadata: Metadata = { title: "Patient register" };
export const dynamic = "force-dynamic";

export default async function PatientsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { deleted } = await searchParams;
  const patients = await (await getStore()).listPatients();
  return (
    <>
      <DemoBanner />
      {deleted && /^P-[0-9A-Z]{8}$/.test(deleted) && !patients.some((p) => p.patient_id === deleted) && (
        <div role="status" className="mb-5 flex items-start gap-3 rounded-xl border border-teal-700/20 bg-sage-100 px-4 py-3 text-sm text-teal-900">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <p>Patient <span className="font-mono">{deleted}</span> and all associated reports, results and documents were permanently deleted.</p>
        </div>
      )}
      <PageHeader
        eyebrow="Patients"
        title="Patient register"
        description="Find a patient by name, phone number or Patient ID."
        actions={<Button asChild variant="outline"><Link href="/register"><UserPlus /> Register patient</Link></Button>}
      />
      <PatientRegister patients={patients} />
    </>
  );
}
