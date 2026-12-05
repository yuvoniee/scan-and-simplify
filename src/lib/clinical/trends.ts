import type { Severity } from "./types";
import type { ReportView } from "./view";

export interface TrendPoint {
  reportId: string;
  /** YYYY-MM-DD: printed report date when known, else upload date. */
  date: string;
  value: number;
  /** Value exactly as printed. */
  raw: string;
  severity: Severity;
  range: string | null;
}

export interface TrendSeries {
  key: string;
  name: string;
  unit: string | null;
  points: TrendPoint[]; // oldest first
  /** Points left out because their unit differed from the rest (never mixed silently). */
  skippedOtherUnit: number;
  change: "up" | "down" | "same";
}

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const normUnit = (s: string | null) => (s ?? "").toLowerCase().replace(/\s+/g, "");

/** Plain numbers only ("10.4", "7,800"); "<5", "Positive", "2.5-3" are not plotted. */
export function numericValue(raw: string | null): number | null {
  if (!raw) return null;
  const t = raw.trim().replace(/,(?=\d{3}\b)/g, "");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Same test across a patient's verified reports, for tests seen at least twice with numeric values. */
export function buildTrends(views: ReportView[]): TrendSeries[] {
  const groups = new Map<string, { name: string; items: (TrendPoint & { unit: string | null })[] }>();
  for (const { report, classification } of views) {
    const date = (report.report_date ?? report.uploaded_at).slice(0, 10);
    for (const r of classification.results) {
      const value = numericValue(r.result);
      if (!r.test_name || value === null) continue;
      const key = normName(r.test_name);
      if (!key) continue;
      const g = groups.get(key) ?? { name: r.test_name, items: [] };
      g.items.push({ reportId: report.report_id, date, value, raw: r.result!, severity: r.severity, range: r.reference_range, unit: r.unit });
      groups.set(key, g);
    }
  }
  const out: TrendSeries[] = [];
  for (const [key, g] of groups) {
    // Use the most common unit; points in another unit are counted, not plotted.
    const counts = new Map<string, number>();
    for (const i of g.items) counts.set(normUnit(i.unit), (counts.get(normUnit(i.unit)) ?? 0) + 1);
    const main = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const kept = g.items.filter((i) => normUnit(i.unit) === main).sort((a, b) => a.date.localeCompare(b.date) || a.reportId.localeCompare(b.reportId));
    if (kept.length < 2) continue;
    const first = kept[0].value;
    const last = kept[kept.length - 1].value;
    out.push({
      key,
      name: g.name,
      unit: kept[0].unit,
      points: kept.map(({ unit: _u, ...p }) => p),
      skippedOtherUnit: g.items.length - kept.length,
      change: last > first ? "up" : last < first ? "down" : "same",
    });
  }
  return out.sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name));
}
