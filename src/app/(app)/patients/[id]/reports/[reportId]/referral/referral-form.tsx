"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const area =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-[15px] text-ink focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-100 print:border-0 print:p-0 print:resize-none";

/** Nurse fills in where and why; printed (or saved as PDF) to hand to the patient. Nothing is stored. */
export function ReferralForm({ defaultReason, children }: { defaultReason: string; children: React.ReactNode }) {
  const [to, setTo] = useState("");
  const [reason, setReason] = useState(defaultReason);
  const [notes, setNotes] = useState("");
  const [signer, setSigner] = useState("");
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="max-w-xl text-sm text-muted">Fill in the blanks, then print it or save it as a PDF to give to the patient. The letter is not stored in the app.</p>
        <Button onClick={() => window.print()}><Printer /> Print / save PDF</Button>
      </div>
      <Card className="p-5 sm:p-8 print:border-0 print:p-0 print:shadow-none">
        {children}
        <section className="space-y-4 pt-4">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-teal-900">Referred to</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Hospital / doctor / department" className={area} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-teal-900">Reason for referral</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={area} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-teal-900">Notes (symptoms, medicines, other history)</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Optional" className={area} />
          </label>
          <div className="grid gap-6 pt-6 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-teal-900">Referred by (name, designation)</span>
              <input value={signer} onChange={(e) => setSigner(e.target.value)} className={area} />
            </label>
            <div>
              <span className="mb-1 block text-sm font-semibold text-teal-900">Signature &amp; stamp</span>
              <div className="h-14 border-b border-dashed border-line" />
            </div>
          </div>
        </section>
      </Card>
    </>
  );
}
