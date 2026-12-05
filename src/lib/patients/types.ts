import { z } from "zod";
import { normalizeIndianPhone } from "./phone";
import { testResultSchema } from "@/lib/extraction/schema";
import type { ReportClassification, ReportReview } from "@/lib/clinical/types";

export const GENDERS = ["female", "male", "other"] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABEL: Record<Gender, string> = { female: "Female", male: "Male", other: "Other" };

export interface Patient {
  /** Internally generated primary key, e.g. "P-7K3M9QXA". */
  patient_id: string;
  full_name: string;
  /** Age in years as given at registration (if no DOB). */
  age_years: number | null;
  date_of_birth: string | null; // YYYY-MM-DD
  gender: Gender | null;
  /** 10-digit normalised Indian mobile. Shared numbers are allowed. */
  phone: string | null;
  address: string | null;
  created_at: string;
  updated_at: string;
}

export interface PatientSummary extends Patient {
  report_count: number;
  last_report_date: string | null; // ISO date of most recent report (report date, else upload date)
}

export interface StoredFile {
  name: string;
  mime: string;
  size: number;
  sha256: string;
}

export interface VerifiedReport {
  report_id: string;
  patient_id: string;
  status: "verified";
  /** Report date as printed on the document (may be any format). */
  report_date_printed: string | null;
  /** Parsed report date (YYYY-MM-DD) if the printed date was unambiguous. */
  report_date: string | null;
  /** When the document was uploaded into this app. */
  uploaded_at: string;
  verified_at: string;
  verified_by: string;
  document_type: string | null;
  hospital_or_lab: string | null;
  doctor_name: string | null;
  /** Identity as printed on the report — kept for audit, not used as patient identity. */
  printed_patient: { name: string | null; age: string | null; gender: string | null; phone: string | null };
  tests: z.infer<typeof testResultSchema>[];
  extraction_notes: string[];
  file: StoredFile | null;
  submission_id: string;
  /** Latest stored classification snapshot (null for reports saved before classification existed). */
  classification: ReportClassification | null;
  classification_id: string | null;
  /** Nurse review acknowledgements, newest first. Review ≠ treatment or resolution. */
  reviews: ReportReview[];
}

/* ---------- Input validation (shared by client forms and API) ---------- */

const trimmed = z.string().trim();

export const patientInputSchema = z
  .object({
    full_name: trimmed.min(2, "Enter the patient's full name.").max(120, "Name is too long."),
    age_years: z
      .union([z.number(), z.string(), z.null()])
      .optional()
      .transform((v, ctx) => {
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 120) {
          ctx.addIssue({ code: "custom", message: "Age must be a whole number between 0 and 120." });
          return z.NEVER;
        }
        return n;
      }),
    date_of_birth: z
      .union([z.string(), z.null()])
      .optional()
      .transform((v, ctx) => {
        if (!v) return null;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
          ctx.addIssue({ code: "custom", message: "Enter a valid date of birth." });
          return z.NEVER;
        }
        if (new Date(v) > new Date()) {
          ctx.addIssue({ code: "custom", message: "Date of birth cannot be in the future." });
          return z.NEVER;
        }
        return v;
      }),
    gender: z.enum(GENDERS).nullable().optional().transform((v) => v ?? null),
    phone: z
      .union([z.string(), z.null()])
      .optional()
      .transform((v, ctx) => {
        const r = normalizeIndianPhone(v);
        if (!r.ok) {
          ctx.addIssue({ code: "custom", message: r.error });
          return z.NEVER;
        }
        return r.value;
      }),
    address: z
      .union([z.string(), z.null()])
      .optional()
      .transform((v) => (v && v.trim() ? v.trim().slice(0, 300) : null)),
  })
  .superRefine((v, ctx) => {
    if (v.age_years === null && v.date_of_birth === null) {
      ctx.addIssue({ code: "custom", path: ["age_years"], message: "Enter the age or the date of birth." });
    }
  });

export type PatientInput = z.input<typeof patientInputSchema>;
export type ValidPatientInput = z.output<typeof patientInputSchema>;

/** Link-report request. Both confirmations must be literally true. */
export const linkReportSchema = z.object({
  submission_id: z.string().uuid(),
  patient_id: z.string().regex(/^P-[0-9A-Z]{8}$/),
  extraction_confirmed: z.literal(true, { message: "The extracted details have not been confirmed by a nurse." }),
  patient_confirmed: z.literal(true, { message: "The patient identity has not been confirmed by a nurse." }),
  extraction: z.object({
    patient: z.object({ name: z.string().nullable(), age: z.string().nullable(), gender: z.string().nullable(), phone: z.string().nullable() }),
    document: z.object({ document_type: z.string().nullable(), hospital_or_lab: z.string().nullable(), report_date: z.string().nullable(), doctor_name: z.string().nullable() }),
    tests: z
      .array(testResultSchema)
      .refine((ts) => ts.every((t) => t.confidence === "clear"), {
        message: "Some results are still marked uncertain. Verify them before saving.",
      }),
    extraction_notes: z.array(z.string()).default([]),
  }),
});
export type LinkReportInput = z.infer<typeof linkReportSchema>;

export function patientAge(p: Pick<Patient, "age_years" | "date_of_birth" | "created_at">, now = new Date()): number | null {
  if (p.date_of_birth) {
    const dob = new Date(p.date_of_birth);
    let age = now.getFullYear() - dob.getFullYear();
    const m = now.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
    return age;
  }
  if (p.age_years === null) return null;
  // Age was recorded at registration; add whole years since then.
  const years = Math.floor((now.getTime() - new Date(p.created_at).getTime()) / (365.25 * 86400000));
  return p.age_years + Math.max(0, years);
}
