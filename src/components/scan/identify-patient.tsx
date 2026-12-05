"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Link2, Loader2, Search, ShieldCheck, UserPlus, UserSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PatientIdentity } from "@/components/patients/patient-card";
import { PatientForm, type PatientFormValues } from "@/components/patients/patient-form";
import type { Extraction } from "@/lib/extraction/schema";
import type { MatchReason } from "@/lib/patients/matching";
import { parsePrintedAge, parsePrintedGender } from "@/lib/patients/parse";
import { normalizeIndianPhone } from "@/lib/patients/phone";
import type { PatientSummary } from "@/lib/patients/types";

type Suggestion = { patient_id: string; reasons: MatchReason[]; patient: PatientSummary };

function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return r.json();
}

export function IdentifyPatient({
  extraction,
  file,
  onBack,
  onSaved,
}: {
  extraction: Extraction;
  file: File;
  onBack: () => void;
  onSaved: (patientId: string, reportId: string) => void;
}) {
  const printed = extraction.patient;
  const probe = useMemo(() => {
    const phone = normalizeIndianPhone(printed.phone);
    return {
      name: printed.name,
      age: parsePrintedAge(printed.age),
      gender: parsePrintedGender(printed.gender),
      phone: phone.ok ? phone.value : null,
      phoneInvalid: !phone.ok,
    };
  }, [printed]);

  const [mode, setMode] = useState<"choose" | "register" | "confirm">("choose");
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PatientSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<PatientSummary | null>(null);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; link?: string } | null>(null);
  // One submission ID per confirmed extraction: retries and double-clicks can't create duplicates.
  const submissionId = useRef(uuid());

  useEffect(() => {
    postJson<{ ok: boolean; suggestions?: Suggestion[] }>("/api/patients/search", {
      probe: { name: probe.name, age: probe.age, gender: probe.gender, phone: probe.phone },
    })
      .then((j) => setSuggestions(j.suggestions ?? []))
      .catch(() => setSuggestions([]));
  }, [probe]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const j = await postJson<{ ok: boolean; results?: PatientSummary[] }>("/api/patients/search", { query });
      setResults(j.results ?? []);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  function choose(p: PatientSummary) {
    setSelected(p);
    setIdentityConfirmed(false);
    setError(null);
    setMode("confirm");
  }

  async function save() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      const body = new FormData();
      body.append(
        "payload",
        JSON.stringify({
          submission_id: submissionId.current,
          patient_id: selected.patient_id,
          extraction_confirmed: true,
          patient_confirmed: identityConfirmed,
          extraction,
        })
      );
      body.append("file", file, file.name);
      const res = await fetch("/api/reports", { method: "POST", body });
      const j = await res.json();
      if (j.ok) return onSaved(j.patient_id, j.report_id);
      if (j.code === "DUPLICATE_REPORT") {
        setError({ message: "This exact document is already saved.", link: `/patients/${j.details.patient_id}/reports/${j.details.report_id}` });
      } else setError({ message: j.message ?? "Could not save the report." });
    } catch {
      setError({ message: "Could not reach the server. Your verified data is still here — try again." });
    } finally {
      setSaving(false);
    }
  }

  const prefill: Partial<PatientFormValues> = {
    full_name: printed.name ?? "",
    age_years: probe.age?.toString() ?? "",
    gender: probe.gender ?? "",
    phone: printed.phone ?? "",
  };
  const prefilled = (Object.keys(prefill) as (keyof PatientFormValues)[]).filter((k) => prefill[k]);

  const printedLine = [printed.name, printed.age, printed.gender, printed.phone ? `phone ${printed.phone}` : null].filter(Boolean).join(" · ");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="bg-sage-50">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Printed on the report</p>
            <p className="mt-0.5 font-medium text-teal-900">{printedLine || "No patient details were found on the report"}</p>
            {probe.phoneInvalid && <p className="mt-1 text-xs text-amber-700">The printed phone number isn&apos;t a valid Indian mobile number, so it wasn&apos;t used for matching.</p>}
          </div>
          <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft /> Back to results</Button>
        </CardContent>
      </Card>

      {mode === "choose" && (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Possible matches</CardTitle>
                <CardDescription>
                  Suggestions only. Check name, age and Patient ID with the patient before choosing.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {suggestions === null ? (
                <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> Looking for existing patients…</p>
              ) : suggestions.length === 0 ? (
                <p className="rounded-xl bg-sage-50 px-4 py-5 text-center text-sm text-muted">
                  No existing patient matches the name or phone number on this report.
                </p>
              ) : (
                <>
                  {suggestions.filter((s) => s.reasons.includes("same_phone")).length > 1 && (
                    <p className="text-sm text-amber-700">
                      Several patients share this phone number. Choose the right person by name and age.
                    </p>
                  )}
                  {suggestions.map((s) => (
                    <button key={s.patient_id} type="button" onClick={() => choose(s.patient)} className="block w-full rounded-xl focus-visible:outline-2" aria-label={`Choose ${s.patient.full_name}, ${s.patient.patient_id}`}>
                      <PatientIdentity patient={s.patient} reasons={s.reasons} className="hover:border-teal-700 hover:bg-sage-50" />
                    </button>
                  ))}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Search the register</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={search} className="flex gap-2" role="search">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
                  <input
                    aria-label="Search by name, phone or Patient ID"
                    placeholder="Name, phone or Patient ID"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-12 w-full rounded-xl border border-line bg-surface pl-12 pr-4 text-[15px] focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-100"
                  />
                </div>
                <Button type="submit" size="lg" disabled={searching}>{searching ? <Loader2 className="animate-spin" /> : <UserSearch />} Search</Button>
              </form>
              {results !== null && (
                results.length === 0 ? (
                  <p className="text-sm text-muted">No patients found.</p>
                ) : (
                  results.map((p) => (
                    <button key={p.patient_id} type="button" onClick={() => choose(p)} className="block w-full rounded-xl" aria-label={`Choose ${p.full_name}, ${p.patient_id}`}>
                      <PatientIdentity patient={p} className="hover:border-teal-700 hover:bg-sage-50" />
                    </button>
                  ))
                )
              )}
            </CardContent>
          </Card>

          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-sage-200 bg-surface p-6 text-center">
            <p className="text-[15px] text-ink">Not registered yet?</p>
            <Button size="lg" variant="secondary" onClick={() => setMode("register")}><UserPlus /> Register new patient</Button>
          </div>
        </>
      )}

      {mode === "register" && (
        <>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl text-teal-900">Register new patient</h2>
            <Button variant="ghost" size="sm" onClick={() => setMode("choose")}><ArrowLeft /> Back to matches</Button>
          </div>
          <PatientForm
            mode="create"
            initial={prefill}
            prefilled={prefilled}
            onSaved={(p) => choose({ ...p, report_count: 0, last_report_date: null })}
            onUseExisting={choose}
            onCancel={() => setMode("choose")}
          />
        </>
      )}

      {mode === "confirm" && selected && (
        <Card className="border-teal-900/20">
          <CardHeader>
            <div>
              <CardTitle>Link report to patient</CardTitle>
              <CardDescription>
                {extraction.document.document_type ?? "Medical report"} · {extraction.tests.length} verified{" "}
                {extraction.tests.length === 1 ? "result" : "results"}
                {extraction.document.report_date ? ` · dated ${extraction.document.report_date}` : ""}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <PatientIdentity patient={selected} selected />
            <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-sage-50 p-4">
              <input type="checkbox" checked={identityConfirmed} onChange={(e) => setIdentityConfirmed(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-teal-900" />
              <span className="text-[15px] text-ink">
                I confirm this report belongs to <strong>{selected.full_name}</strong> (<span className="font-mono">{selected.patient_id}</span>).
              </span>
            </label>
            {error && (
              <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">
                {error.message} {error.link && <Link href={error.link} className="font-medium underline">Open saved report</Link>}
              </p>
            )}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="ghost" size="lg" onClick={() => setMode("choose")} disabled={saving}>Choose a different patient</Button>
              <Button size="lg" onClick={save} disabled={!identityConfirmed || saving}>
                {saving ? <Loader2 className="animate-spin" /> : <Link2 />} Save to patient record
              </Button>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted"><ShieldCheck className="size-3.5" /> The original document is stored with the report for later review.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
