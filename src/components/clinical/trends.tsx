import { ArrowDownRight, ArrowRight, ArrowUpRight, LineChart } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SEVERITY_LABEL } from "@/lib/clinical/engine";
import type { TrendSeries } from "@/lib/clinical/trends";
import { formatDate } from "@/lib/utils";

/** Literal class names so Tailwind generates them. */
const DOT_FILL = { red: "fill-crit-600", orange: "fill-urg-600", yellow: "fill-out-600", green: "fill-ok-600", grey: "fill-neu-500" } as const;

const W = 240;
const H = 56;
const PAD = 6;

/** Small line of values over time. Values are as printed; the dots carry the severity colour. */
function Sparkline({ s }: { s: TrendSeries }) {
  const vals = s.points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(1, s.points.length - 1);
  const y = (v: number) => H - PAD - ((v - min) / span) * (H - 2 * PAD);
  const d = s.points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-14 w-full" role="img" aria-label={`${s.name}: ${s.points.map((p) => p.raw).join(", ")}`}>
      <path d={d} fill="none" stroke="var(--color-teal-700)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {s.points.map((p, i) => (
        <circle key={p.reportId + i} cx={x(i)} cy={y(p.value)} r="4" className={DOT_FILL[p.severity]} stroke="var(--color-surface)" strokeWidth="1.5" />
      ))}
    </svg>
  );
}

const CHANGE = {
  up: { icon: ArrowUpRight, text: "Higher than first" },
  down: { icon: ArrowDownRight, text: "Lower than first" },
  same: { icon: ArrowRight, text: "Unchanged" },
};

export function TrendsCard({ series }: { series: TrendSeries[] }) {
  if (!series.length) return null;
  return (
    <Card className="mb-6">
      <CardHeader>
        <div className="flex items-center gap-3">
          <LineChart className="size-5 text-teal-700" />
          <div>
            <CardTitle>Results over time</CardTitle>
            <CardDescription>Tests found in more than one verified report. Up or down is not good or bad by itself; compare each value with its printed range.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {series.map((s) => {
          const last = s.points[s.points.length - 1];
          const C = CHANGE[s.change];
          return (
            <div key={s.key} className="rounded-xl border border-line p-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-medium text-teal-900">{s.name}</p>
                <p className="text-sm tabular-nums text-ink">
                  {last.raw} <span className="text-muted">{s.unit ?? ""}</span>
                </p>
              </div>
              <Sparkline s={s} />
              <p className="flex items-center gap-1 text-xs text-muted">
                <C.icon className="size-3.5" aria-hidden /> {C.text} · {s.points.length} reports · latest {SEVERITY_LABEL[last.severity].toLowerCase()}
              </p>
              <ol className="mt-2 space-y-0.5 text-xs text-muted">
                {s.points.map((p, i) => (
                  <li key={p.reportId + i} className="flex justify-between gap-2 tabular-nums">
                    <span>{formatDate(p.date)}</span>
                    <span className="text-ink">{p.raw}{p.range ? <span className="text-muted"> (range {p.range})</span> : null}</span>
                  </li>
                ))}
              </ol>
              {s.skippedOtherUnit > 0 && (
                <p className="mt-2 text-xs text-amber-700">{s.skippedOtherUnit} result{s.skippedOtherUnit === 1 ? "" : "s"} in a different unit not shown on this line.</p>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
