"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Cpu, Eye, Info, Loader2, RotateCcw, ScanText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { UploadDropzone } from "@/components/scan/upload-dropzone";
import { DocumentPreview, FileSummary } from "@/components/scan/document-preview";
import { VerificationForm } from "@/components/scan/verification-form";
import { IdentifyPatient } from "@/components/scan/identify-patient";
import { ScanSteps } from "@/components/scan/scan-steps";
import { DemoBanner } from "@/components/layout/demo-banner";
import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/lib/extraction/constants";
import type { ExtractResponse, Extraction } from "@/lib/extraction/schema";
import { prepareImageForUpload } from "@/lib/image-prep";

type Phase =
  | { name: "empty" }
  | { name: "selected" }
  | { name: "processing"; startedAt: number }
  | { name: "error"; message: string; retryable: boolean }
  | { name: "review"; extraction: Extraction; durationMs: number }
  | { name: "identify"; data: Extraction; durationMs: number }
  | { name: "saving-redirect" };

type Health = { reachable: boolean; modelInstalled: boolean; model: string } | null;

function validate(file: File): string | null {
  const typeOk = (ACCEPTED_TYPES as readonly string[]).includes(file.type) || /\.(jpe?g|png|pdf)$/i.test(file.name);
  if (!typeOk) return "This file type isn't supported. Please choose a JPG, PNG or PDF.";
  if (file.size > MAX_UPLOAD_BYTES) return `This file is larger than ${MAX_UPLOAD_MB} MB. Please choose a smaller file.`;
  return null;
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return <span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

export default function ScanPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: "empty" });
  const [fileError, setFileError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch("/api/extract-report", { cache: "no-store" })
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth({ reachable: false, modelInstalled: false, model: "" }));
  }, []);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const selectFile = useCallback((f: File) => {
    const err = validate(f);
    if (err) {
      setFileError(err);
      return;
    }
    abortRef.current?.abort();
    setFileError(null);
    setFile(f);
    setUrl(URL.createObjectURL(f));
    setPhase({ name: "selected" });
  }, []);

  function reset() {
    abortRef.current?.abort();
    setFile(null);
    setUrl(null);
    setFileError(null);
    setShowOriginal(false);
    setPhase({ name: "empty" });
  }

  async function extract() {
    if (!file) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase({ name: "processing", startedAt: Date.now() });
    try {
      const body = new FormData();
      const prepared = await prepareImageForUpload(file);
      body.append("file", prepared, file.name);
      const res = await fetch("/api/extract-report", { method: "POST", body, signal: controller.signal });
      let json: ExtractResponse;
      try {
        json = await res.json();
      } catch {
        throw new Error("The server returned an unreadable response.");
      }
      if (json.ok) {
        setPhase({ name: "review", extraction: json.extraction, durationMs: json.durationMs });
      } else {
        const retryable = !["UNSUPPORTED_TYPE", "FILE_TOO_LARGE", "PDF_NOT_SUPPORTED", "NO_FILE"].includes(json.code);
        setPhase({ name: "error", message: json.message, retryable });
      }
    } catch (e) {
      if (controller.signal.aborted) {
        setPhase({ name: "selected" });
        return;
      }
      setPhase({ name: "error", message: e instanceof Error ? e.message : "Could not reach the server.", retryable: true });
    }
  }

  const isPdf = file?.type === "application/pdf" || /\.pdf$/i.test(file?.name ?? "");
  const busy = phase.name === "processing";
  const inReview = phase.name === "review";
  const step = phase.name === "identify" || phase.name === "saving-redirect" ? 4 : inReview ? 3 : phase.name === "processing" ? 2 : 1;

  return (
    <>
      <PageHeader
        eyebrow="Scan report"
        title={phase.name === "identify" ? "Who is this report for?" : inReview ? "Check the extracted details" : "Add a medical report"}
        description={
          phase.name === "identify"
            ? "Choose the patient this report belongs to, or register them. Nothing is saved until you confirm."
            : inReview
            ? "Compare each value with the original. Edit anything that was read incorrectly."
            : "Photograph a paper report or upload a file. It is read on this computer — nothing is sent to the internet."
        }
      />

      <ScanSteps current={step} />
      {step === 4 && <DemoBanner />}

      {health && (!health.reachable || !health.modelInstalled) && step < 3 && (
        <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink">
          <Cpu className="mt-0.5 size-4 shrink-0 text-muted" />
          <p>
            {!health.reachable
              ? "The local AI service (Ollama) isn't responding. You can still choose a file, but reading it will fail until Ollama is started."
              : `The AI model "${health.model}" isn't installed in Ollama yet.`}
          </p>
        </div>
      )}

      {phase.name === "saving-redirect" ? (
        <p className="flex items-center gap-2 text-muted"><Loader2 className="size-4 animate-spin" /> Saved. Opening patient profile…</p>
      ) : phase.name === "identify" && file ? (
        <IdentifyPatient
          extraction={phase.data}
          file={file}
          onBack={() => setPhase({ name: "review", extraction: phase.data, durationMs: phase.durationMs })}
          onSaved={(pid, rid) => {
            setPhase({ name: "saving-redirect" });
            router.push(`/patients/${pid}?saved=${rid}`);
          }}
        />
      ) : inReview && file && url ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="xl:sticky xl:top-6 xl:self-start">
            <div className="mb-3 flex items-center justify-between xl:hidden">
              <Button variant="outline" onClick={() => setShowOriginal((s) => !s)} aria-expanded={showOriginal}>
                <Eye /> {showOriginal ? "Hide original" : "View original report"}
              </Button>
            </div>
            <div className={showOriginal ? "block" : "hidden xl:block"}>
              <DocumentPreview file={file} url={url} className="max-h-[80vh]" />
              <p className="mt-2 text-xs text-muted">
                Read in {(phase.durationMs / 1000).toFixed(0)}s by the local model. Original kept on this screen for comparison.
              </p>
            </div>
          </div>
          <VerificationForm
            initial={phase.extraction}
            onDiscard={reset}
            onConfirm={(data) => {
              setPhase({ name: "identify", data, durationMs: phase.durationMs });
              window.scrollTo({ top: 0 });
            }}
          />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardContent className="space-y-4 p-4 sm:p-6">
              {!file || !url ? (
                <UploadDropzone onFile={selectFile} />
              ) : (
                <>
                  <FileSummary file={file} onRemove={reset} onReplace={selectFile} disabled={busy} />
                  <div className="relative">
                    <DocumentPreview file={file} url={url} className="max-h-[460px]" />
                    {busy && <div className="absolute inset-0 rounded-xl bg-white/60 backdrop-blur-[1px]" aria-hidden />}
                  </div>

                  {isPdf ? (
                    <div role="alert" className="flex gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-700">
                      <Info className="mt-0.5 size-4 shrink-0" />
                      <div>
                        <p className="font-semibold">PDF reading isn&apos;t available yet</p>
                        <p className="mt-1">
                          To make sure no page is missed, please upload a clear photo (JPG or PNG) of each page instead.
                          Use <strong>Replace</strong> above to choose an image.
                        </p>
                      </div>
                    </div>
                  ) : phase.name === "processing" ? (
                    <div role="status" aria-live="polite" className="flex items-center gap-4 rounded-xl bg-sage-50 p-4">
                      <Loader2 className="size-6 shrink-0 animate-spin text-teal-800" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-teal-900">Reading the report on this computer…</p>
                        <p className="text-sm text-muted">
                          Elapsed <Elapsed since={phase.startedAt} /> · this usually takes under two minutes.
                        </p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => abortRef.current?.abort()}>
                        <X /> Cancel
                      </Button>
                    </div>
                  ) : phase.name === "error" ? (
                    <div role="alert" className="rounded-xl border border-coral-500/30 bg-coral-50 p-4">
                      <div className="flex gap-3 text-sm text-coral-700">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        <p>{phase.message}</p>
                      </div>
                      {phase.retryable && (
                        <Button className="mt-3" variant="outline" onClick={extract}>
                          <RotateCcw /> Try again
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Button size="lg" className="w-full" onClick={extract}>
                      <ScanText /> Read report details
                    </Button>
                  )}
                </>
              )}
              {fileError && (
                <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{fileError}</p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Tips for a clear scan</CardTitle>
                <CardDescription>Better photos mean fewer corrections.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3 text-sm text-ink">
                {[
                  "Place the report flat on a plain surface.",
                  "Use daylight or a bright lamp; avoid shadows.",
                  "Keep all four corners inside the frame.",
                  "One photo per page — make sure reference ranges are readable.",
                ].map((t, i) => (
                  <li key={t} className="flex gap-3">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-sage-100 text-xs font-semibold text-teal-900">{i + 1}</span>
                    {t}
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex gap-2.5 rounded-xl bg-sage-100 p-3.5 text-xs text-teal-800">
                <Info className="mt-0.5 size-4 shrink-0" />
                <p>
                  Values are compared only with the reference range printed on the report. Scan &amp; Simplify does not
                  diagnose, judge urgency or recommend treatment.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
