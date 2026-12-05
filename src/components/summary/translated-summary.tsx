"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Languages, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LANGUAGE_NAME, type ReportSummary, type SummaryContent } from "@/lib/summary/types";
import { SummaryPreview } from "./summary-preview";

// Per-tab cache: the same summary revision is translated only once per language.
const cache = new Map<string, SummaryContent>();

export function TranslatedSummary({ summary, language }: { summary: ReportSummary; language: "kn" | "hi" }) {
  const key = `${summary.summary_id}:${summary.updated_at}:${language}`;
  const [content, setContent] = useState<SummaryContent | null>(() => cache.get(key) ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const hit = cache.get(key);
    if (hit) {
      setContent(hit);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    setContent(null);
    try {
      const res = await fetch(`/api/summaries/${summary.summary_id}/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
      });
      const j = await res.json();
      if (j.ok) {
        cache.set(key, j.content);
        setContent(j.content);
      } else setError(j.message ?? "Translation failed.");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setLoading(false);
    }
  }, [key, language, summary.summary_id]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <p role="note" className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700">
        <Languages className="mt-0.5 size-4 shrink-0" />
        Machine-translated. Please have a nurse review before sharing.
      </p>
      <p className="text-xs text-muted">
        Translated from the English {summary.status === "approved" ? "approved" : "draft"} summary (revision {summary.revision}). Values, units, ranges,
        dates, test names and the patient name are kept exactly as in English. Edit and approve in English.
      </p>

      {loading && (
        <p role="status" aria-live="polite" className="flex items-center gap-3 rounded-xl bg-sage-50 p-4 text-sm text-teal-900">
          <Loader2 className="size-5 animate-spin" /> Translating into {LANGUAGE_NAME[language]}…
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-coral-500/30 bg-coral-50 p-4 text-sm text-coral-700">
          <p className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error} Showing the original English summary.</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={load}><RotateCcw /> Retry</Button>
        </div>
      )}

      {(content || error) && (
        <div className="rounded-2xl border border-dashed border-amber-500/50 bg-[#FFFDF7] p-5">
          {content ? (
            <SummaryPreview language={language} content={content} facts={summary.facts} />
          ) : (
            <SummaryPreview language="en" content={summary.content} facts={summary.facts} />
          )}
        </div>
      )}
    </div>
  );
}
