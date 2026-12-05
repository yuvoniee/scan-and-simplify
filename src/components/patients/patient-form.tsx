"use client";

import { useEffect, useId, useState } from "react";
import { AlertTriangle, ArrowLeft, Loader2, Pencil, ShieldCheck, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPhone, normalizeIndianPhone } from "@/lib/patients/phone";
import { GENDER_LABEL, GENDERS, patientInputSchema, type Gender, type Patient, type PatientSummary } from "@/lib/patients/types";
import type { MatchReason } from "@/lib/patients/matching";
import { cn, formatDate } from "@/lib/utils";
import { PatientIdentity } from "./patient-card";

export interface PatientFormValues {
  full_name: string;
  age_mode: "age" | "dob";
  age_years: string;
  date_of_birth: string;
  gender: Gender | "";
  phone: string;
  address: string;
}

type Field = "full_name" | "age_years" | "date_of_birth" | "gender" | "phone" | "address";
type Suggestion = { patient_id: string; reasons: MatchReason[]; patient: PatientSummary };

export const emptyPatientForm: PatientFormValues = {
  full_name: "",
  age_mode: "age",
  age_years: "",
  date_of_birth: "",
  gender: "",
  phone: "",
  address: "",
};

function toPayload(v: PatientFormValues) {
  return {
    full_name: v.full_name,
    age_years: v.age_mode === "age" ? v.age_years : null,
    date_of_birth: v.age_mode === "dob" ? v.date_of_birth || null : null,
    gender: v.gender || null,
    phone: v.phone || null,
    address: v.address || null,
  };
}

const inputCls =
  "h-12 w-full rounded-xl border border-line bg-surface px-4 text-[15px] text-ink placeholder:text-muted/70 focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-100";

function FieldShell({
  label,
  htmlFor,
  error,
  hint,
  prefilled,
  optional,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  prefilled?: boolean;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2">
        <label htmlFor={htmlFor} className="text-sm font-medium text-teal-900">
          {label} {optional && <span className="font-normal text-muted">(optional)</span>}
        </label>
        {prefilled && (
          <span className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2 py-0.5 text-[11px] font-medium text-teal-800">
            <Sparkles className="size-3" /> From report — check
          </span>
        )}
      </div>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-err` : undefined} role="alert" className="mt-1.5 text-sm text-coral-700">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function PatientForm({
  mode,
  patientId,
  initial,
  prefilled = [],
  onSaved,
  onUseExisting,
  onCancel,
}: {
  mode: "create" | "edit";
  patientId?: string;
  initial?: Partial<PatientFormValues>;
  /** Fields whose initial value came from the scanned report. */
  prefilled?: (keyof PatientFormValues)[];
  onSaved: (patient: Patient) => void;
  /** If provided, nurse can pick a suggested existing patient instead of creating one. */
  onUseExisting?: (patient: PatientSummary) => void;
  onCancel?: () => void;
}) {
  const uid = useId();
  const id = (f: string) => `${uid}-${f}`;
  const [values, setValues] = useState<PatientFormValues>({ ...emptyPatientForm, ...initial });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [ackDifferent, setAckDifferent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const set = <K extends keyof PatientFormValues>(k: K, v: PatientFormValues[K]) => {
    setValues((s) => ({ ...s, [k]: v }));
    setErrors((e) => ({ ...e, [k === "age_mode" ? "age_years" : k]: undefined }));
  };

  const nameMatches = (suggestions ?? []).filter((s) => s.reasons.includes("same_name") || s.reasons.includes("similar_name"));
  const phoneSharers = (suggestions ?? []).filter((s) => s.reasons.includes("same_phone"));

  useEffect(() => {
    if (step !== "review") return;
    const payload = toPayload(values);
    const ctrl = new AbortController();
    setSuggestions(null);
    fetch("/api/patients/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        probe: {
          name: payload.full_name,
          age: payload.age_years ? Number(payload.age_years) : null,
          gender: payload.gender,
          phone: payload.phone,
        },
        exclude_id: patientId,
      }),
    })
      .then((r) => r.json())
      .then((j) => setSuggestions(j.ok ? j.suggestions : []))
      .catch(() => !ctrl.signal.aborted && setSuggestions([]));
    return () => ctrl.abort();
  }, [step, values, patientId]);

  function review(e: React.FormEvent) {
    e.preventDefault();
    const parsed = patientInputSchema.safeParse(toPayload(values));
    if (!parsed.success) {
      const fe = parsed.error.flatten().fieldErrors as Partial<Record<Field, string[]>>;
      const next: Partial<Record<Field, string>> = {};
      for (const k of Object.keys(fe) as Field[]) next[k] = fe[k]?.[0];
      if (values.age_mode === "dob" && next.age_years && !next.date_of_birth) next.date_of_birth = next.age_years;
      setErrors(next);
      return;
    }
    setAckDifferent(false);
    setSubmitError(null);
    setStep("review");
  }

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(mode === "create" ? "/api/patients" : `/api/patients/${patientId}`, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...toPayload(values), acknowledge_matches: ackDifferent || nameMatches.length === 0 }),
      });
      const j = await res.json();
      if (j.ok) return onSaved(j.patient);
      if (j.code === "POSSIBLE_DUPLICATE") {
        setSubmitError("A patient with a similar name was registered in the meantime. Please review the matches.");
        setStep("edit");
        setTimeout(() => setStep("review"), 0);
      } else if (j.code === "VALIDATION" && j.details) {
        const d = j.details as Partial<Record<Field, string[]>>;
        setErrors(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v?.[0]])));
        setStep("edit");
      } else setSubmitError(j.message ?? "Could not save. Please try again.");
    } catch {
      setSubmitError("Could not reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const isPrefilled = (k: keyof PatientFormValues) => prefilled.includes(k);
  const phonePreview = normalizeIndianPhone(values.phone);

  if (step === "review") {
    const payload = toPayload(values);
    const rows: [string, string][] = [
      ["Full name", payload.full_name.trim()],
      [values.age_mode === "age" ? "Age" : "Date of birth", values.age_mode === "age" ? `${payload.age_years} years` : formatDate(payload.date_of_birth!)],
      ["Gender", payload.gender ? GENDER_LABEL[payload.gender] : "Not recorded"],
      ["Phone", phonePreview.ok ? formatPhone(phonePreview.value) : values.phone],
      ["Address", payload.address?.trim() || "Not recorded"],
    ];
    const blocked = nameMatches.length > 0 && !ackDifferent;
    return (
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{mode === "create" ? "Review before registering" : "Review changes"}</CardTitle>
              <CardDescription>
                {mode === "create" ? "A Patient ID will be generated when you register." : `Patient ID ${patientId} will not change.`}
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setStep("edit")}><Pencil /> Edit</Button>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-line rounded-xl border border-line">
              {rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[130px_1fr] gap-3 px-4 py-3 text-[15px]">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-medium text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        {suggestions === null ? (
          <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> Checking for existing patients…</p>
        ) : (
          <>
            {nameMatches.length > 0 && (
              <Card className="border-amber-500/40">
                <CardHeader>
                  <div className="flex gap-3">
                    <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-700" />
                    <div>
                      <CardTitle>Possible existing {nameMatches.length === 1 ? "patient" : "patients"}</CardTitle>
                      <CardDescription>
                        {mode === "create"
                          ? "Check that this person is not already registered. Records are never merged automatically."
                          : "Another record has a similar name. Make sure you are editing the right person."}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {nameMatches.map((s) => (
                    <div key={s.patient_id} className="space-y-2">
                      <PatientIdentity patient={s.patient} reasons={s.reasons} />
                      {onUseExisting && mode === "create" && (
                        <Button variant="outline" size="sm" onClick={() => onUseExisting(s.patient)}>
                          <Users /> This is the same person — use this record
                        </Button>
                      )}
                    </div>
                  ))}
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-sage-50 p-3">
                    <input type="checkbox" checked={ackDifferent} onChange={(e) => setAckDifferent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-teal-900" />
                    <span className="text-[15px]">I have checked: {nameMatches.length === 1 ? "this is a different person" : "these are different people"}.</span>
                  </label>
                </CardContent>
              </Card>
            )}
            {phoneSharers.length > 0 && (
              <div className="flex gap-3 rounded-xl border border-line bg-surface p-4 text-sm text-ink">
                <Users className="mt-0.5 size-4 shrink-0 text-teal-700" />
                <p>
                  This phone number is also recorded for {phoneSharers.length} other {phoneSharers.length === 1 ? "patient" : "patients"} (
                  {phoneSharers.map((s) => s.patient.full_name).join(", ")}). Shared family numbers are allowed — records stay separate.
                </p>
              </div>
            )}
          </>
        )}

        {submitError && <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{submitError}</p>}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="lg" onClick={() => setStep("edit")}><ArrowLeft /> Back</Button>
          <Button size="lg" disabled={submitting || suggestions === null || blocked} onClick={submit}>
            {submitting ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
            {mode === "create" ? "Register patient" : "Save changes"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={review} noValidate className="space-y-5">
      <Card>
        <CardContent className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
          <div className="sm:col-span-2">
            <FieldShell label="Full name" htmlFor={id("name")} error={errors.full_name} prefilled={isPrefilled("full_name")}>
              <input id={id("name")} autoComplete="off" className={inputCls} value={values.full_name} onChange={(e) => set("full_name", e.target.value)} aria-invalid={!!errors.full_name} aria-describedby={errors.full_name ? `${id("name")}-err` : undefined} />
            </FieldShell>
          </div>

          <div>
            <div role="radiogroup" aria-label="Age or date of birth" className="mb-2 inline-flex rounded-xl bg-sage-100 p-1">
              {(["age", "dob"] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={values.age_mode === m} onClick={() => set("age_mode", m)}
                  className={cn("h-9 rounded-lg px-3 text-sm font-medium", values.age_mode === m ? "bg-surface text-teal-900 shadow-sm" : "text-muted")}>
                  {m === "age" ? "Age" : "Date of birth"}
                </button>
              ))}
            </div>
            {values.age_mode === "age" ? (
              <FieldShell label="Age in years" htmlFor={id("age")} error={errors.age_years} prefilled={isPrefilled("age_years")}>
                <input id={id("age")} inputMode="numeric" className={inputCls} value={values.age_years} onChange={(e) => set("age_years", e.target.value.replace(/[^\d]/g, ""))} aria-invalid={!!errors.age_years} aria-describedby={errors.age_years ? `${id("age")}-err` : undefined} />
              </FieldShell>
            ) : (
              <FieldShell label="Date of birth" htmlFor={id("dob")} error={errors.date_of_birth ?? errors.age_years}>
                <input id={id("dob")} type="date" max={new Date().toISOString().slice(0, 10)} className={inputCls} value={values.date_of_birth} onChange={(e) => set("date_of_birth", e.target.value)} />
              </FieldShell>
            )}
          </div>

          <FieldShell label="Gender" error={errors.gender} prefilled={isPrefilled("gender")} optional>
            <div role="radiogroup" aria-label="Gender" className="grid grid-cols-3 gap-2">
              {GENDERS.map((g) => (
                <button key={g} type="button" role="radio" aria-checked={values.gender === g} onClick={() => set("gender", values.gender === g ? "" : g)}
                  className={cn("h-12 rounded-xl border text-[15px] font-medium", values.gender === g ? "border-teal-900 bg-teal-900 text-ivory" : "border-line bg-surface text-teal-900 hover:bg-sage-50")}>
                  {GENDER_LABEL[g]}
                </button>
              ))}
            </div>
          </FieldShell>

          <FieldShell
            label="Mobile number"
            htmlFor={id("phone")}
            error={errors.phone}
            prefilled={isPrefilled("phone")}
            optional
            hint="10 digits, +91 optional. Family members may share a number."
          >
            <input id={id("phone")} type="tel" inputMode="tel" autoComplete="off" placeholder="98765 43210" className={inputCls} value={values.phone} onChange={(e) => set("phone", e.target.value)} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? `${id("phone")}-err` : undefined} />
          </FieldShell>

          <div className="sm:col-span-2">
            <FieldShell label="Address" htmlFor={id("addr")} error={errors.address} optional>
              <textarea id={id("addr")} rows={2} className={cn(inputCls, "h-auto py-3")} value={values.address} onChange={(e) => set("address", e.target.value)} placeholder="Street / village, taluk" />
            </FieldShell>
          </div>
        </CardContent>
      </Card>
      {submitError && <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{submitError}</p>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {onCancel && <Button type="button" variant="ghost" size="lg" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" size="lg">Review details</Button>
      </div>
    </form>
  );
}
