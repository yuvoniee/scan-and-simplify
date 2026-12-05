"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DeletePatientButton({
  patientId,
  patientName,
  reportCount,
  documentCount,
}: {
  patientId: string;
  patientName: string;
  reportCount: number;
  documentCount: number;
}) {
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false); // guards against double clicks even before React re-renders
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !inFlight.current && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
    setTyped("");
    setError(null);
  }

  async function confirmDelete() {
    if (inFlight.current || typed !== patientId) return;
    inFlight.current = true;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/patients/${patientId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm_patient_id: typed }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) {
        setError(j?.message ?? "The patient could not be deleted. Nothing was changed.");
        return;
      }
      router.replace(`/patients?deleted=${encodeURIComponent(patientId)}`);
      router.refresh();
    } catch {
      setError("Could not reach the server. The patient was NOT deleted.");
    } finally {
      inFlight.current = false;
      setDeleting(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        className="border-coral-500/50 text-coral-700 hover:bg-coral-50"
        onClick={() => setOpen(true)}
      >
        <Trash2 /> Delete patient
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-teal-950/40 p-4 sm:items-center" onClick={() => !deleting && close()}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={`${uid}-title`}
            aria-describedby={`${uid}-desc`}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-coral-50 text-coral-700">
                <AlertTriangle className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id={`${uid}-title`} className="text-lg font-semibold text-teal-900">
                  Are you sure you want to permanently delete this patient?
                </h2>
                <div id={`${uid}-desc`} className="mt-2 text-sm text-ink">
                  <p>
                    <strong>{patientName}</strong> (<span className="font-mono">{patientId}</span>). This cannot be undone. It deletes:
                  </p>
                  <ul className="mt-2 list-disc space-y-0.5 pl-5">
                    <li>The patient profile</li>
                    <li>{reportCount} associated medical {reportCount === 1 ? "report" : "reports"}</li>
                    <li>All test results</li>
                    <li>The patient&apos;s report history (classifications, reviews and summaries)</li>
                    <li>{documentCount} original uploaded report {documentCount === 1 ? "document" : "documents"}</li>
                  </ul>
                </div>
              </div>
              <button type="button" aria-label="Cancel" onClick={close} disabled={deleting} className="rounded-lg p-1 text-muted hover:bg-sage-50">
                <X className="size-5" />
              </button>
            </div>

            <label htmlFor={`${uid}-confirm`} className="mt-5 block text-sm font-medium text-teal-900">
              To confirm, type the Patient ID <span className="font-mono">{patientId}</span>
            </label>
            <input
              id={`${uid}-confirm`}
              ref={inputRef}
              value={typed}
              onChange={(e) => setTyped(e.target.value.trim().toUpperCase())}
              autoComplete="off"
              spellCheck={false}
              disabled={deleting}
              className="mt-1.5 h-12 w-full rounded-xl border border-line px-4 font-mono text-[15px] focus:border-coral-500 focus:outline-none focus:ring-4 focus:ring-coral-50"
            />

            {error && <p role="alert" className="mt-3 rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{error}</p>}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" size="lg" onClick={close} disabled={deleting}>Cancel</Button>
              <Button
                size="lg"
                className="bg-coral-700 text-white hover:bg-coral-500"
                disabled={typed !== patientId || deleting}
                onClick={confirmDelete}
              >
                {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete permanently
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
