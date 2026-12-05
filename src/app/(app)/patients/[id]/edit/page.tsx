import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { DemoBanner } from "@/components/layout/demo-banner";
import { EditPatient } from "@/components/patients/edit-patient";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit patient" };

export default async function EditPatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await (await getStore()).getPatient(id);
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <DemoBanner />
      <PageHeader eyebrow={p.patient_id} title="Edit patient details" description="Correct details or update the phone number. The Patient ID stays the same." />
      <EditPatient
        patientId={p.patient_id}
        initial={{
          full_name: p.full_name,
          age_mode: p.date_of_birth ? "dob" : "age",
          age_years: p.age_years?.toString() ?? "",
          date_of_birth: p.date_of_birth ?? "",
          gender: p.gender ?? "",
          phone: p.phone ?? "",
          address: p.address ?? "",
        }}
      />
    </div>
  );
}
