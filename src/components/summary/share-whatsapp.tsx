"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, MessageCircle, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { maskPhone } from "@/lib/patients/phone";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp/message";
import { LANGUAGE_NAME, LANGUAGES, type Language, type ReportSummary } from "@/lib/summary/types";
import { cn } from "@/lib/utils";

type Preview = { message: string; machine_translated: boolean; patient_name: string; registered_phone: string | null; revision: number };

/** "Share via WhatsApp" for a NURSE-APPROVED summary. Opens wa.me with a pre-filled message; the nurse presses Send. */
export function ShareWhatsApp({ approved, defaultLanguage }: { approved: ReportSummary | null; defaultLanguage: Language }) {
  const [open, setOpen] = useState(false);
  if (!approved) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled title="Approve the summary first"><MessageCircle /> Share via WhatsApp</Button>
        <span className="text-xs text-muted">Available after a nurse approves the summary.</span>
      </div>
    );
  }
  return (
    <>
      <Button variant="outline" className="border-[#1F6B3F]/40 text-[#1F6B3F] hover:bg-[#E6F2EA]" onClick={() => setOpen(true)}>
        <MessageCircle /> Share via WhatsApp
      </Button>
      {open && <ShareDialog summary={approved} defaultLanguage={defaultLanguage} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ summary, defaultLanguage, onClose }: { summary: ReportSummary; defaultLanguage: Language; onClose: () => void }) {
  const uid = useId();
  const [language, setLanguage] = useState<Language>(defaultLanguage);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [numberConfirmed, setNumberConfirmed] = useState(false);
  const [consent, setConsent] = useState(false);
  const [translationReviewed, setTranslationReviewed] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);

  const number = normalizeWhatsAppNumber(phone);
  const needsTranslationCheck = language !== "en";
  const canOpen = !!preview && number.ok && numberConfirmed && consent && (!needsTranslationCheck || translationReviewed) && !sending;

  const post = useCallback(
    (body: Record<string, unknown>) =>
      fetch(`/api/summaries/${summary.summary_id}/whatsapp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()),
    [summary.summary_id]
  );

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setPreviewError(null);
    setPreview(null);
    try {
      const j = await post({ language, dry_run: true });
      if (j.ok) setPreview(j);
      else setPreviewError(j.message ?? "The message could not be prepared.");
    } catch {
      setPreviewError("Could not reach the server.");
    } finally {
      setLoading(false);
    }
  }, [language, post]);

  useEffect(() => {
    loadPreview();
    setTranslationReviewed(false);
  }, [loadPreview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sending && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, sending]);

  async function openWhatsApp() {
    if (!canOpen) return;
    // Open the tab synchronously (avoids popup blockers), then point it at wa.me once the server approves.
    const win = window.open("about:blank", "_blank");
    setSending(true);
    setError(null);
    try {
      const j = await post({ language, phone, number_confirmed: numberConfirmed, consent, translation_reviewed: translationReviewed });
      if (!j.ok) {
        win?.close();
        setError(j.message ?? "WhatsApp could not be opened.");
        return;
      }
      if (win) {
        win.opener = null;
        win.location.href = j.url;
      } else window.location.href = j.url;
      setOpened(true);
    } catch {
      win?.close();
      setError("Could not reach the server. Nothing was shared.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-teal-950/40 p-4 sm:items-center" onClick={() => !sending && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={`${uid}-title`} className="flex items-center gap-2 text-lg font-semibold text-teal-900">
              <MessageCircle className="size-5 text-[#1F6B3F]" /> Share via WhatsApp
            </h2>
            <p className="mt-0.5 text-sm text-muted">Nurse-approved summary · revision {summary.revision}. WhatsApp opens with the message filled in — you press Send.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} disabled={sending} className="rounded-lg p-1 text-muted hover:bg-sage-50"><X className="size-5" /></button>
        </div>

        {opened ? (
          <div className="mt-6 space-y-4">
            <p role="status" className="flex items-start gap-2 rounded-xl bg-sage-100 px-4 py-3 text-sm text-teal-900">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> WhatsApp opened with the message pre-filled for {number.ok ? number.display : "the patient"}. Review it and press Send in WhatsApp. Nothing has been sent automatically.
            </p>
            <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <dl className="grid grid-cols-[110px_1fr] gap-y-1 text-sm">
              <dt className="text-muted">Patient</dt>
              <dd className="font-medium text-ink">{preview?.patient_name ?? "…"}</dd>
            </dl>

            <div role="radiogroup" aria-label="Message language" className="flex flex-wrap gap-2">
              {LANGUAGES.map((l) => (
                <button key={l} type="button" role="radio" aria-checked={language === l} onClick={() => setLanguage(l)} disabled={sending}
                  className={cn("h-10 rounded-xl border px-3 text-sm font-medium", language === l ? "border-teal-900 bg-teal-900 text-ivory" : "border-line bg-white text-teal-900 hover:bg-sage-50")}>
                  {LANGUAGE_NAME[l]}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor={`${uid}-phone`} className="mb-1.5 block text-sm font-medium text-teal-900">Patient&apos;s WhatsApp number</label>
              <input
                id={`${uid}-phone`}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => { setPhone(e.target.value); setNumberConfirmed(false); }}
                aria-invalid={!!phone && !number.ok}
                className="h-12 w-full rounded-xl border border-line px-4 text-[15px] focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-100"
              />
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className={phone && !number.ok ? "text-coral-700" : "text-muted"}>
                  {phone ? (number.ok ? `Will open: ${number.display}` : number.error) : "India (+91) is used if no country code is entered."}
                </span>
                {preview?.registered_phone && (
                  <button type="button" className="font-medium text-teal-900 underline" onClick={() => { setPhone(preview.registered_phone!); setNumberConfirmed(false); }}>
                    Use registered number ({maskPhone(preview.registered_phone)})
                  </button>
                )}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-sm font-medium text-teal-900">Message preview</p>
              {loading ? (
                <p className="flex items-center gap-2 rounded-xl bg-sage-50 p-4 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> Preparing message{language !== "en" ? " (translating)" : ""}…</p>
              ) : previewError ? (
                <div role="alert" className="rounded-xl bg-coral-50 p-4 text-sm text-coral-700">
                  <p className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {previewError}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={loadPreview}><RotateCcw /> Retry</Button>
                    {language !== "en" && <Button size="sm" variant="ghost" onClick={() => setLanguage("en")}>Use English</Button>}
                  </div>
                </div>
              ) : (
                <pre lang={language} className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-[#F3F7F2] p-4 font-sans text-sm leading-relaxed text-ink">{preview?.message}</pre>
              )}
              {preview?.machine_translated && (
                <p className="mt-2 text-xs font-medium text-amber-700">Machine-translated from the approved English summary. Please review before sharing.</p>
              )}
            </div>

            <div className="space-y-3 rounded-xl bg-sage-50 p-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" checked={numberConfirmed} onChange={(e) => setNumberConfirmed(e.target.checked)} disabled={!number.ok} className="mt-0.5 size-5 shrink-0 accent-teal-900" />
                <span className="text-[15px]">I have confirmed with the patient that <strong>{number.ok ? number.display : "this number"}</strong> is their WhatsApp number.</span>
              </label>
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-teal-900" />
                <span className="text-[15px]">The patient has agreed to receive their report summary on WhatsApp.</span>
              </label>
              {needsTranslationCheck && (
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={translationReviewed} onChange={(e) => setTranslationReviewed(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-teal-900" />
                  <span className="text-[15px]">I have reviewed this machine translation and it matches the approved summary.</span>
                </label>
              )}
            </div>

            {error && <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{error}</p>}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" size="lg" onClick={onClose} disabled={sending}>Cancel</Button>
              <Button size="lg" className="bg-[#1F6B3F] text-white hover:bg-[#185632]" disabled={!canOpen} onClick={openWhatsApp}>
                {sending ? <Loader2 className="animate-spin" /> : <MessageCircle />} Open WhatsApp
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
