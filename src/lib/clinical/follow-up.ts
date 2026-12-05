import type { Patient } from "@/lib/patients/types";
import type { ReportView } from "./view";

/** Days after a report with results needing attention before the patient is due for a recheck. */
export const FOLLOW_UP_DAYS = Number(process.env.NEXT_PUBLIC_FOLLOW_UP_DAYS) || 28;

export interface FollowUp {
  patient: Patient;
  latest: ReportView;
  /** Results in the latest report that need attention (outside range / urgent / critical). */
  flagged: { name: string; result: string; unit: string | null }[];
  dueDate: string; // YYYY-MM-DD
  daysOverdue: number; // negative = due in N days
}

const DAY = 86_400_000;

/**
 * Patients whose most recent verified report has results needing attention. A newer report
 * (any result) clears it — the patient came back. Not a diagnosis: a reminder list for the nurse.
 */
export function followUps(views: ReportView[], patients: Patient[], now = new Date(), days = FOLLOW_UP_DAYS): FollowUp[] {
  const latestByPatient = new Map<string, ReportView>();
  for (const v of views) {
    const cur = latestByPatient.get(v.report.patient_id);
    const date = (x: ReportView) => (x.report.report_date ?? x.report.uploaded_at).slice(0, 10) + x.report.uploaded_at;
    if (!cur || date(v) > date(cur)) latestByPatient.set(v.report.patient_id, v);
  }
  const byId = new Map(patients.map((p) => [p.patient_id, p]));
  const out: FollowUp[] = [];
  for (const [pid, latest] of latestByPatient) {
    const patient = byId.get(pid);
    if (!patient) continue;
    const flagged = latest.classification.results
      .filter((r) => r.severity === "red" || r.severity === "orange" || r.severity === "yellow")
      .map((r) => ({ name: r.test_name ?? "Test", result: r.result ?? "—", unit: r.unit }));
    if (!flagged.length) continue;
    const base = new Date((latest.report.report_date ?? latest.report.uploaded_at).slice(0, 10) + "T00:00:00Z");
    const due = new Date(base.getTime() + days * DAY);
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    out.push({ patient, latest, flagged, dueDate: due.toISOString().slice(0, 10), daysOverdue: Math.round((today - due.getTime()) / DAY) });
  }
  return out.sort((a, b) => b.daysOverdue - a.daysOverdue);
}
