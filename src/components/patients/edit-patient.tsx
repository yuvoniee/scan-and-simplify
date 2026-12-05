"use client";

import { useRouter } from "next/navigation";
import { PatientForm, type PatientFormValues } from "./patient-form";

export function EditPatient({ patientId, initial }: { patientId: string; initial: PatientFormValues }) {
  const router = useRouter();
  return (
    <PatientForm
      mode="edit"
      patientId={patientId}
      initial={initial}
      onSaved={() => {
        router.push(`/patients/${patientId}`);
        router.refresh();
      }}
      onCancel={() => router.back()}
    />
  );
}
