"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search, SearchX, UserPlus, Users } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { searchPatients } from "@/lib/patients/matching";
import { maskPhone } from "@/lib/patients/phone";
import type { PatientSummary } from "@/lib/patients/types";
import { formatDate } from "@/lib/utils";
import { patientSubtitle } from "./patient-card";

export function PatientRegister({ patients }: { patients: PatientSummary[] }) {
  const [query, setQuery] = useState("");
  // Same search logic as the server; runs locally for instant results.
  const results = useMemo(() => {
    if (!query.trim()) return patients;
    const ids = new Set(searchPatients(patients, query).map((p) => p.patient_id));
    return patients.filter((p) => ids.has(p.patient_id));
  }, [patients, query]);

  if (patients.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Users}
          title="No patients registered yet"
          description="Register a patient, or scan a report and register the patient from it."
          action={<Button asChild><Link href="/register"><UserPlus /> Register patient</Link></Button>}
        />
      </Card>
    );
  }

  return (
    <>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
        <input
          type="search"
          aria-label="Search patients"
          placeholder="Search by name, phone number or Patient ID"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-14 w-full rounded-2xl border border-line bg-surface pl-12 pr-4 text-base shadow-card focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-100"
        />
      </div>
      <p className="mb-3 text-sm text-muted" aria-live="polite">
        {query.trim()
          ? `${results.length} of ${patients.length} ${patients.length === 1 ? "patient" : "patients"} match`
          : `${patients.length} registered ${patients.length === 1 ? "patient" : "patients"}`}
      </p>

      <Card className="overflow-hidden">
        {results.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No matching patients"
            description="Check the spelling, try the phone number, or register a new patient."
            action={<Button asChild variant="secondary"><Link href="/register"><UserPlus /> Register patient</Link></Button>}
          />
        ) : (
          <>
            <div className="hidden grid-cols-[2fr_1.1fr_1fr_0.9fr_24px] gap-4 border-b border-line bg-sage-50 px-6 py-3 text-xs font-semibold uppercase tracking-wider text-muted md:grid">
              <span>Patient</span><span>Patient ID</span><span>Phone</span><span>Last report</span><span />
            </div>
            <ul className="divide-y divide-line">
              {results.map((p) => (
                <li key={p.patient_id}>
                  <Link
                    href={`/patients/${p.patient_id}`}
                    aria-label={`View profile of ${p.full_name}`}
                    className="flex items-center gap-3 px-4 py-4 hover:bg-sage-50 sm:px-6 md:grid md:grid-cols-[2fr_1.1fr_1fr_0.9fr_24px] md:gap-4"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={p.full_name} />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-teal-900">{p.full_name}</p>
                        <p className="truncate text-sm text-muted">
                          {patientSubtitle(p)}
                          <span className="md:hidden"> · {maskPhone(p.phone)}</span>
                        </p>
                        <p className="font-mono text-xs text-muted md:hidden">{p.patient_id}</p>
                      </div>
                    </div>
                    <span className="hidden font-mono text-sm text-ink md:block">{p.patient_id}</span>
                    <span className="hidden text-sm text-ink md:block">{maskPhone(p.phone)}</span>
                    <span className="hidden text-sm text-ink md:block">
                      {p.last_report_date ? formatDate(p.last_report_date) : <span className="text-muted">None</span>}
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </>
  );
}
