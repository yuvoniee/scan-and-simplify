"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PatientForm } from "@/components/patients/patient-form";

export default function RegisterPatientPage() {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-3xl">
      <DemoBanner />
      <PageHeader
        eyebrow="Register patient"
        title="New patient"
        description="Check for an existing record first. A unique Patient ID is created when you register."
      />
      <PatientForm
        mode="create"
        onSaved={(p) => router.push(`/patients/${p.patient_id}?registered=1`)}
        onUseExisting={(p) => router.push(`/patients/${p.patient_id}`)}
        onCancel={() => router.back()}
      />
    </div>
  );
}
