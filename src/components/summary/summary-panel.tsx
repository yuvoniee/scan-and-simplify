"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BadgeCheck, FlaskConical, Languages, Loader2, Pencil, RefreshCw, RotateCcw, Save, Sparkles, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SECTION_TITLE } from "@/lib/summary/i18n";
import { LANGUAGE_NAME, LANGUAGES, SECTION_KEYS, type Language, type ReportSummary, type SummaryContent, type SummaryWarning } from "@/lib/summary/types";
import { cn, formatDate, formatTime } from "@/lib/utils";
import { SummaryPreview } from "./summary-preview";
import { ReadAloud } from "./read-aloud";
import { TranslatedSummary } from "./translated-summary";
import { ShareWhatsApp } from "./share-whatsapp";

type WithWarnings = ReportSummary & { warnings?: SummaryWarning[] };


function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return <span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

const stamp = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;

export function SummaryPanel({
  reportId,
  initial,
  model,
  enabledLanguages,
}: {
  reportId: string;
  initial: WithWarnings[];
  model: string;
  enabledLanguages: readonly Language[];
}) {
  const [summaries, setSummaries] = useState<WithWarnings[]>(initial);
  // Each language has its own draft → approve flow. Hindi/Kannada are written by AI (no English template);
  // before one exists, the nurse can preview a machine translation of the English summary.
  const [viewLang, setViewLang] = useState<Language>("en");
  const language: Language = viewLang;
  const [busy, setBusy] = useState<null | { kind: "generate" | "save" | "approve" | "revise"; since: number }>(null);
  const [error, setError] = useState<{ message: string; retry?: () => void; issues?: SummaryWarning[] } | null>(null);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState<SummaryContent | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [ackWarnings, setAckWarnings] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const forLang = useMemo(() => summaries.filter((s) => s.language === language).sort((a, b) => b.revision - a.revision), [summaries, language]);
  const approved = forLang.find((s) => s.status === "approved") ?? null;
  const draft = forLang[0]?.status === "draft" ? forLang[0] : null;
  const current = draft ?? approved;
  const warnings = draft?.warnings ?? [];
  const blocking = warnings.filter((w) => w.blocking);
  const advisory = warnings.filter((w) => !w.blocking);
  const enabled = enabledLanguages.includes(language);
  const aiOnly = language !== "en";
  const english = useMemo(() => {
    const en = summaries.filter((s) => s.language === "en").sort((a, b) => b.revision - a.revision);
    return en.find((s) => s.status === "approved") ?? en[0] ?? null;
  }, [summaries]);

  useEffect(() => {
    setEditing(false);
    setText(null);
    setReviewed(false);
    setAckWarnings(false);
    setError(null);
  }, [language, draft?.summary_id]);

  function upsert(s: WithWarnings) {
    setSummaries((all) => [s, ...all.filter((x) => x.summary_id !== s.summary_id)]);
  }

  async function call(kind: NonNullable<typeof busy>["kind"], url: string, init: RequestInit, retry: () => void) {
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy({ kind, since: Date.now() });
    setError(null);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal, headers: { "Content-Type": "application/json" } });
      const j = await res.json();
      if (j.ok) {
        setFallbackNote(j.fallback ? `The AI version could not be produced (${j.fallback.message}) — the template summary was used instead.` : null);
        upsert(j.summary);
        return j.summary as WithWarnings;
      }
      if ((j.code === "WARNINGS_NOT_ACKNOWLEDGED" || j.code === "BLOCKING_ISSUES") && draft) upsert({ ...draft, warnings: j.details });
      setError({ message: j.message ?? "Something went wrong.", retry: j.code === "LANGUAGE_NOT_SUPPORTED" ? undefined : retry, issues: Array.isArray(j.details) ? j.details : undefined });
    } catch {
      if (!controller.signal.aborted) setError({ message: "Could not reach the server. Nothing was changed.", retry });
    } finally {
      setBusy(null);
    }
    return null;
  }

  const generate = () => call("generate", `/api/reports/${reportId}/summaries`, { method: "POST", body: JSON.stringify({ language, mode: "template" }) }, generate);
  const generateAi = () => call("generate", `/api/reports/${reportId}/summaries`, { method: "POST", body: JSON.stringify({ language, mode: "ai" }) }, generateAi);
  const isTemplate = (s: ReportSummary) => s.model.startsWith("template:");
  const saveEdits = async () => {
    if (!draft || !text) return;
    const s = await call("save", `/api/summaries/${draft.summary_id}`, { method: "PATCH", body: JSON.stringify({ content: text }) }, saveEdits);
    if (s) setEditing(false);
  };
  const approve = () => {
    if (!draft) return;
    call(
      "approve",
      `/api/summaries/${draft.summary_id}/approve`,
      { method: "POST", body: JSON.stringify({ content: text ?? draft.content, acknowledge_warnings: ackWarnings, confirm_reviewed: true }) },
      approve
    );
  };
  const revise = () => approved && call("revise", `/api/summaries/${approved.summary_id}/revise`, { method: "POST" }, revise);

  const shown = text ?? current?.content ?? null;
  const unsaved = !!text && !!draft && JSON.stringify(text) !== JSON.stringify(draft.content);

  return (
    <Card>
      <CardHeader className="flex-wrap">
        <div>
          <CardTitle className="flex items-center gap-2"><Languages className="size-5 text-teal-700" /> Patient-friendly summary</CardTitle>
          <CardDescription>Generated by AI (Google Gemini). A nurse must review and approve it. Nothing is sent to the patient from here.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div role="radiogroup" aria-label="Display language" className="flex flex-wrap gap-2">
          {LANGUAGES.map((l) => {
            const has = summaries.find((s) => s.language === l && s.status === "approved");
            return (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={viewLang === l}
                onClick={() => setViewLang(l)}
                disabled={!!busy || editing}
                className={cn("inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-medium", viewLang === l ? "border-teal-900 bg-teal-900 text-ivory" : "border-line bg-surface text-teal-900 hover:bg-sage-50")}
              >
                {LANGUAGE_NAME[l]}
                {has ? <BadgeCheck className="size-4" aria-label="approved summary exists" /> : summaries.some((s) => s.language === l) ? <Sparkles className="size-4" aria-label="draft exists" /> : null}
              </button>
            );
          })}
        </div>

        {/* Availability */}
        <p className="flex flex-wrap items-center gap-2 rounded-xl bg-sage-50 px-3 py-2 text-xs text-teal-800">
          <FlaskConical className="size-3.5" />
          Every language is reviewed and approved by a nurse. ಕನ್ನಡ and हिन्दी summaries are written by AI in that language and checked automatically.
        </p>
        <>
        {!aiOnly && <ShareWhatsApp approved={approved} defaultLanguage={viewLang} />}
        {fallbackNote && <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-700">{fallbackNote}</p>}

        {/* Status line */}
        {current && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {current.status === "approved" ? (
              <Badge tone="success"><BadgeCheck className="size-3" /> Nurse-approved · revision {current.revision}</Badge>
            ) : (
              <Badge tone="amber"><Sparkles className="size-3" /> Draft — not approved · revision {current.revision}</Badge>
            )}
            {current.status === "approved" && current.approved_by_name && current.approved_at && (
              <span className="text-muted">Approved by {current.approved_by_name}, {stamp(current.approved_at)}</span>
            )}
            <Badge tone={isTemplate(current) ? "neutral" : "teal"}>{isTemplate(current) ? "Template summary (no AI)" : `AI-generated · ${current.model}`}</Badge>
            <span className="text-muted">Last updated {stamp(current.updated_at)}{current.edited ? " · edited by nurse" : ""}</span>
          </div>
        )}
        {draft && approved && (
          <p className="text-xs text-muted">An approved revision ({approved.revision}) exists; this newer draft is not approved yet.</p>
        )}

        {/* Busy / error */}
        {busy?.kind === "generate" && (
          <div role="status" aria-live="polite" className="flex items-center gap-4 rounded-xl bg-sage-50 p-4">
            <Loader2 className="size-6 shrink-0 animate-spin text-teal-800" />
            <div className="flex-1">
              <p className="font-medium text-teal-900">Preparing the {LANGUAGE_NAME[language]} summary…</p>
              <p className="text-sm text-muted">Elapsed <Elapsed since={busy.since} /> · the AI version can take a few minutes{aiOnly ? "." : "; if it fails, the template is used."}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => abortRef.current?.abort()}><X /> Cancel</Button>
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-coral-500/30 bg-coral-50 p-4 text-sm text-coral-700">
            <p className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error.message}</p>
            {error.issues && error.issues.length > 0 && (
              <ul className="mt-2 list-disc pl-9 text-xs">{error.issues.map((w, i) => <li key={i}>{w.message}: <span className="font-mono">{w.detail}</span></li>)}</ul>
            )}
            {error.retry && <Button className="mt-3" variant="outline" size="sm" onClick={error.retry}><RotateCcw /> Try again</Button>}
          </div>
        )}

        {/* Empty state */}
        {!current && !busy && (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-sage-200 bg-sage-50 px-6 py-10 text-center">
            <Sparkles className="mb-3 size-7 text-teal-800" />
            <p className="font-medium text-teal-900">No {LANGUAGE_NAME[language]} summary yet</p>
            <p className="mt-1 max-w-md text-sm text-muted">The summary explains the verified results and their existing classification in simple words. It never changes values or urgency.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {aiOnly ? (
                <Button size="lg" onClick={generateAi} disabled={!enabled}><Sparkles /> Generate with AI ({model})</Button>
              ) : (
                <>
                  <Button size="lg" onClick={generate} disabled={!enabled}><Sparkles /> Generate summary</Button>
                  <Button size="lg" variant="outline" onClick={generateAi} disabled={!enabled}>Try AI version ({model}, slow)</Button>
                </>
              )}
            </div>
            <p className="mt-2 text-xs text-muted">{aiOnly ? "Written by AI in this language and checked automatically. If the AI is busy, try again in a minute." : "The standard summary is built instantly from the verified results. The AI version falls back to it automatically if the AI fails."}</p>
          </div>
        )}
        {aiOnly && !current && !busy && english && (
          <div className="space-y-2">
            <p className="text-xs text-muted">Meanwhile, a machine translation of the English summary (not approved, for reference only):</p>
            <TranslatedSummary summary={english} language={language as "kn" | "hi"} />
          </div>
        )}

        {/* Draft editing */}
        {current && shown && (
          editing && draft ? (
            <div className="space-y-4">
              {SECTION_KEYS.map((k) => (
                <div key={k}>
                  <label htmlFor={`sum-${k}`} className="mb-1 block text-sm font-medium text-teal-900">{SECTION_TITLE[language][k]}</label>
                  <textarea
                    id={`sum-${k}`}
                    lang={language}
                    rows={k === "findings" || k === "attention" ? 5 : 3}
                    value={shown[k]}
                    maxLength={2500}
                    onChange={(e) => setText({ ...shown, [k]: e.target.value })}
                    className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-[15px] leading-relaxed focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-100"
                  />
                </div>
              ))}
              <p className="text-xs text-muted">The results table and the important note are fixed and cannot be edited here.</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={saveEdits} disabled={!unsaved || !!busy}>{busy?.kind === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save edits</Button>
                <Button variant="ghost" onClick={() => { setText(null); setEditing(false); }} disabled={!!busy}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className={cn("rounded-2xl border p-5", current.status === "approved" ? "border-teal-700/25 bg-surface" : "border-dashed border-amber-500/50 bg-paper")}>
              {current.status === "draft" && <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-amber-700">Draft preview — not approved</p>}
              <SummaryPreview language={language} content={shown} facts={current.facts} />
              {current.status === "approved" && (
                <div className="mt-4 border-t border-line pt-4">
                  <ReadAloud content={shown} language={language} />
                </div>
              )}
            </div>
          )
        )}

        {/* Safety checks */}
        {draft && blocking.length > 0 && (
          <div role="alert" className="rounded-xl border border-coral-500/40 bg-coral-50 p-4 text-sm text-coral-700">
            <p className="flex items-center gap-2 font-semibold"><XCircle className="size-4" /> Must be fixed before approval ({blocking.length})</p>
            <ul className="mt-2 list-disc space-y-0.5 pl-5">{blocking.map((w, i) => <li key={i}>{w.message}: <span className="font-mono">{w.detail}</span></li>)}</ul>
            <p className="mt-2 text-xs">Edit the text, or regenerate.</p>
          </div>
        )}
        {draft && advisory.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-50 p-4 text-sm text-amber-700">
            <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" /> Check before approving ({advisory.length})</p>
            <ul className="mt-2 list-disc space-y-0.5 pl-5">{advisory.map((w, i) => <li key={i}>{w.message}: <span className="font-mono">{w.detail}</span></li>)}</ul>
            <p className="mt-2 text-xs">Edit the text to fix these, or acknowledge them below if you have checked they are acceptable.</p>
          </div>
        )}

        {/* Actions */}
        {current && !editing && (
          <div className="space-y-4">
            {draft && (
              <div className="space-y-3 rounded-xl bg-sage-50 p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-teal-900" />
                  <span className="text-[15px]">I have read this summary, compared it with the verified report, and it contains no diagnosis or treatment advice.</span>
                </label>
                {advisory.length > 0 && (
                  <label className="flex cursor-pointer items-start gap-3">
                    <input type="checkbox" checked={ackWarnings} onChange={(e) => setAckWarnings(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-teal-900" />
                    <span className="text-[15px]">I have checked each warning above and the text is acceptable.</span>
                  </label>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {draft && (
                <>
                  <Button size="lg" onClick={approve} disabled={!reviewed || blocking.length > 0 || (advisory.length > 0 && !ackWarnings) || !!busy}>
                    {busy?.kind === "approve" ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Approve summary
                  </Button>
                  <Button size="lg" variant="outline" onClick={() => { setText(draft.content); setEditing(true); }} disabled={!!busy}><Pencil /> Edit</Button>
                </>
              )}
              {!draft && approved && (
                <Button size="lg" variant="outline" onClick={revise} disabled={!!busy}><Pencil /> Edit (creates new revision)</Button>
              )}
              {!aiOnly && <Button size="lg" variant="ghost" onClick={generate} disabled={!!busy || !enabled}><RefreshCw /> New template summary</Button>}
              <Button size="lg" variant="ghost" onClick={generateAi} disabled={!!busy || !enabled}><Sparkles /> {aiOnly ? "Regenerate with AI" : "Try AI version"}</Button>
            </div>
          </div>
        )}
        </>
      </CardContent>
    </Card>
  );
}
