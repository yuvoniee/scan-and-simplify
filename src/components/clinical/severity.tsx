import { AlertOctagon, AlertTriangle, CheckCircle2, CircleDashed, CircleHelp, ShieldAlert, type LucideIcon } from "lucide-react";
import { OVERALL_TEXT, SEVERITY_LABEL } from "@/lib/clinical/engine";
import type { ReportClassification, ResultClassification, Severity } from "@/lib/clinical/types";
import { cn, formatDate, formatTime } from "@/lib/utils";

/** Colour + icon + text for every severity — never colour alone. */
export const SEVERITY_STYLE: Record<Severity, { icon: LucideIcon; chip: string; card: string; dot: string }> = {
  red: { icon: AlertOctagon, chip: "bg-[#FDECEC] text-[#9B1C1C] ring-[#B42318]/40", card: "border-[#B42318]/50 bg-[#FDECEC] text-[#7A1515]", dot: "bg-[#B42318]" },
  orange: { icon: AlertTriangle, chip: "bg-[#FFF0E3] text-[#9A3412] ring-[#C2410C]/40", card: "border-[#C2410C]/50 bg-[#FFF0E3] text-[#7C2D12]", dot: "bg-[#C2410C]" },
  yellow: { icon: CircleHelp, chip: "bg-[#FDF3D7] text-[#7A5600] ring-[#C99A1E]/40", card: "border-[#C99A1E]/50 bg-[#FDF6E1] text-[#6B4C00]", dot: "bg-[#C99A1E]" },
  green: { icon: CheckCircle2, chip: "bg-[#E6F2EA] text-[#1F6B3F] ring-[#1F6B3F]/25", card: "border-[#1F6B3F]/30 bg-[#EEF6F0] text-[#1A5634]", dot: "bg-[#1F6B3F]" },
  grey: { icon: CircleDashed, chip: "bg-[#EEF0EE] text-[#55605D] ring-[#55605D]/20", card: "border-line bg-[#F3F4F2] text-[#3F4846]", dot: "bg-[#8A9491]" },
};

export function SeverityBadge({ severity, label, className }: { severity: Severity; label?: string; className?: string }) {
  const s = SEVERITY_STYLE[severity];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset", s.chip, className)}>
      <s.icon className="size-3.5" aria-hidden />
      {label ?? SEVERITY_LABEL[severity]}
    </span>
  );
}

export function UrgencyCard({ c, source }: { c: ReportClassification; source: "snapshot" | "computed_now" }) {
  const s = SEVERITY_STYLE[c.overall];
  const t = OVERALL_TEXT[c.overall];
  const escalations = [...new Set(c.results.map((r) => r.escalation_instruction).filter((x): x is string => !!x))];
  const highRisk = c.overall === "red" || c.overall === "orange";
  return (
    <section aria-label="Overall report urgency" className={cn("rounded-2xl border-2 p-5 sm:p-6", s.card)}>
      <div className="flex items-start gap-4">
        <s.icon className="mt-1 size-8 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] opacity-80">Overall report priority</p>
          <h2 className="mt-1 font-display text-3xl">{t.headline}</h2>
          <p className="mt-1 text-[15px]">{t.description}</p>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm opacity-90">
            {(["red", "orange", "yellow", "green", "grey"] as const).filter((k) => c.counts[k]).map((k) => (
              <span key={k}>{c.counts[k]} {SEVERITY_LABEL[k].toLowerCase()}</span>
            ))}
          </p>
          {highRisk && (
            <div className="mt-4 rounded-xl bg-white/70 p-3 text-sm text-ink">
              <p className="flex items-center gap-2 font-semibold"><ShieldAlert className="size-4" /> Escalation</p>
              {escalations.length ? (
                <ul className="mt-1 list-disc pl-5">{escalations.map((e) => <li key={e}>{e}</li>)}</ul>
              ) : (
                <p className="mt-1">No approved escalation instruction is configured for this rule. Follow your PHC&apos;s escalation protocol.</p>
              )}
            </div>
          )}
          <p className="mt-3 text-xs opacity-75">
            {source === "snapshot"
              ? `Classified ${formatDate(c.classified_at)}, ${formatTime(c.classified_at)} with ${c.ruleset.length ? `rules ${c.ruleset.join(", ")}` : "no approved thresholds (printed ranges only)"}. Later rule changes do not alter this.`
              : "No stored classification for this report — shown using today's approved rules."}
          </p>
        </div>
      </div>
    </section>
  );
}

export function VerificationWarnings({ c }: { c: ReportClassification }) {
  if (c.verification.complete) return null;
  return (
    <div role="note" className="flex items-start gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink">
      <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted" />
      <div>
        <p className="font-semibold">Verification / context incomplete</p>
        <ul className="mt-0.5 list-disc pl-5 text-muted">{c.verification.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      </div>
    </div>
  );
}

export function ClassifiedResultsTable({ results }: { results: ResultClassification[] }) {
  if (!results.length) return <p className="text-sm text-muted">No test results recorded.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[640px] text-left text-[15px]">
        <thead className="bg-sage-50 text-xs uppercase tracking-wider text-muted">
          <tr>
            {["Test", "Result", "Unit", "Printed range", "Classification", "Reason", "Verified"].map((h) => (
              <th key={h} scope="col" className="px-3 py-2.5 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {results.map((r, i) => (
            <tr key={i} className={r.severity === "red" ? "bg-[#FFF7F7]" : r.severity === "orange" ? "bg-[#FFFAF5]" : undefined}>
              <td className="px-3 py-2.5 font-medium text-teal-900">{r.test_name ?? "—"}</td>
              <td className="px-3 py-2.5 tabular-nums">{r.result ?? "—"}</td>
              <td className="px-3 py-2.5 text-muted">{r.unit ?? "—"}</td>
              <td className="px-3 py-2.5 tabular-nums text-muted">{r.reference_range ?? "Not printed"}</td>
              <td className="px-3 py-2.5"><SeverityBadge severity={r.severity} /></td>
              <td className="px-3 py-2.5 text-sm text-ink">
                {r.reason}
                {r.rule_source && <span className="block text-xs text-muted">Source: {r.rule_source}</span>}
                {r.rules_not_applied.length > 0 && (
                  <span className="block text-xs text-muted">
                    Not applied: {r.rules_not_applied.map((x) => `${x.rule_id} v${x.version} (${x.why})`).join("; ")}
                  </span>
                )}
              </td>
              <td className="px-3 py-2.5 text-sm">{r.verified ? "Yes" : <span className="font-medium text-amber-700">No</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Most urgent results first (grey last), for timeline summaries. */
export function KeyResults({ results, limit = 4 }: { results: ResultClassification[]; limit?: number }) {
  const rank = { red: 0, orange: 1, yellow: 2, green: 3, grey: 4 } as const;
  const top = results.map((r, i) => ({ r, i })).sort((a, b) => rank[a.r.severity] - rank[b.r.severity] || a.i - b.i).slice(0, limit);
  if (!top.length) return <p className="text-sm text-muted">No test results recorded.</p>;
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {top.map(({ r, i }) => (
        <li key={i} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[15px]">
          <span className="font-medium text-teal-900">{r.test_name ?? "—"}</span>
          <span className="tabular-nums">{r.result ?? "—"} <span className="text-muted">{r.unit ?? ""}</span></span>
          <SeverityBadge severity={r.severity} />
        </li>
      ))}
      {results.length > limit && <li className="px-3 py-2 text-xs text-muted">+ {results.length - limit} more results</li>}
    </ul>
  );
}
