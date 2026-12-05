import { CalendarDays, Fingerprint, Phone } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { maskPhone } from "@/lib/patients/phone";
import { GENDER_LABEL, patientAge, type PatientSummary } from "@/lib/patients/types";
import { REASON_LABEL, type MatchReason } from "@/lib/patients/matching";
import { cn, formatDate } from "@/lib/utils";

export function patientSubtitle(p: PatientSummary) {
  const age = patientAge(p);
  return [age !== null ? `${age} y` : null, p.gender ? GENDER_LABEL[p.gender] : null].filter(Boolean).join(" · ") || "Age not recorded";
}

/** Compact identity card with enough detail to tell family members apart. */
export function PatientIdentity({
  patient,
  reasons,
  selected,
  className,
}: {
  patient: PatientSummary;
  reasons?: MatchReason[];
  selected?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border bg-surface p-4 text-left transition-colors",
        selected ? "border-teal-900 ring-2 ring-teal-900" : "border-line",
        className
      )}
    >
      <Avatar name={patient.full_name} />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-teal-900">{patient.full_name}</p>
        <p className="text-sm text-muted">{patientSubtitle(patient)}</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1 font-mono"><Fingerprint className="size-3.5" />{patient.patient_id}</span>
          <span className="inline-flex items-center gap-1"><Phone className="size-3.5" />{maskPhone(patient.phone)}</span>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="size-3.5" />
            {patient.last_report_date ? `Last report ${formatDate(patient.last_report_date)}` : "No reports yet"}
          </span>
        </div>
        {reasons && reasons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {reasons.map((r) => <Badge key={r} tone={r === "same_phone" || r === "same_name" ? "amber" : "neutral"}>{REASON_LABEL[r]}</Badge>)}
          </div>
        )}
      </div>
    </div>
  );
}
