"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import type { ReportReview, Severity } from "@/lib/clinical/types";
import { formatDate, formatTime } from "@/lib/utils";
import { SeverityBadge } from "./severity";

export function ReviewPanel({
  reportId,
  severity,
  reviewed,
  reviews,
}: {
  reportId: string;
  severity: Severity;
  reviewed: boolean;
  reviews: ReportReview[];
}) {
  const router = useRouter();
  const highRisk = severity === "red" || severity === "orange";
  const [ack, setAck] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports/${reportId}/review`, { method: "POST" });
      const j = await res.json();
      if (!j.ok) setError(j.message ?? "The review could not be recorded.");
      else {
        setAck(false);
        router.refresh();
      }
    } catch {
      setError("Could not reach the server. The review was NOT recorded.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className={highRisk && !reviewed ? "border-2 border-[#C2410C]/50" : undefined}>
      <CardHeader>
        <div>
          <CardTitle>Nurse review</CardTitle>
          <CardDescription>Recording a review does not mean the patient has been treated or the issue is resolved.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {reviews.length > 0 && (
          <ul className="space-y-2">
            {reviews.map((r) => (
              <li key={r.review_id} className="flex flex-wrap items-center gap-2 rounded-xl bg-sage-50 px-3 py-2 text-sm">
                <ClipboardCheck className="size-4 text-teal-800" />
                <span>Reviewed by <strong>{r.reviewed_by_name}</strong> on {formatDate(r.reviewed_at)}, {formatTime(r.reviewed_at)}</span>
                <SeverityBadge severity={r.severity_at_review} />
              </li>
            ))}
          </ul>
        )}
        {highRisk && !reviewed && (
          <p className="rounded-xl bg-[#FFF0E3] px-4 py-3 text-sm font-medium text-[#7C2D12]">
            This report has {severity === "red" ? "CRITICAL" : "URGENT"} results that have not been reviewed yet.
          </p>
        )}
        {highRisk ? (
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-teal-900" />
            <span className="text-[15px]">
              I have reviewed the {severity === "red" ? "critical" : "urgent"} results on this report and will follow the PHC escalation protocol.
            </span>
          </label>
        ) : null}
        {error && <p role="alert" className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700">{error}</p>}
        <Button size="lg" variant={highRisk ? "primary" : "secondary"} disabled={saving || (highRisk && !ack)} onClick={submit}>
          {saving ? <Loader2 className="animate-spin" /> : <ClipboardCheck />} Record review
        </Button>
      </CardContent>
    </Card>
  );
}
