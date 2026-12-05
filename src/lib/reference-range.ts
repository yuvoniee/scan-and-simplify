/**
 * Compare a printed result against the reference range printed on the SAME report.
 *
 * Deterministic application code — no AI, no built-in medical thresholds.
 * When anything is ambiguous (qualitative results, multiple ranges, mismatched
 * units, "<5" style results) we return "unknown" rather than guess.
 */

export type RangeStatus = "within" | "outside" | "unknown";

export interface RangeCheck {
  status: RangeStatus;
  /** Short nurse-facing explanation. */
  reason: string;
}

const NUM = String.raw`(-?\d+(?:\.\d+)?)`;
const FLAG = /^(h|l|high|low|\*+|↑|↓)$/i;

export function normaliseUnit(u: string | null | undefined): string {
  return (u ?? "")
    .toLowerCase()
    .replace(/µ|μ/g, "u")
    .replace(/\s+/g, "")
    .replace(/^\((.*)\)$/, "$1");
}

/** Parse a numeric result like "12.5", "1,200", "12.5 H", "12.5 g/dL". */
export function parseResult(result: string, unit: string | null): number | null {
  const m = result.trim().replace(/,(?=\d{3}\b)/g, "").match(new RegExp(`^${NUM}\\s*(.*)$`));
  if (!m) return null;
  const rest = m[2].trim();
  if (rest && !FLAG.test(rest) && normaliseUnit(rest) !== normaliseUnit(unit)) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

type Range = { low: number | null; high: number | null; lowInclusive: boolean; highInclusive: boolean; unit: string };

/** Parse "13.0 - 17.0", "70 to 110 mg/dL", "< 200", "<= 5.6", "> 40", "Up to 40". */
export function parseRange(range: string): Range | null {
  const r = range.trim().replace(/[–—]/g, "-").replace(/,(?=\d{3}\b)/g, "");

  let m = r.match(new RegExp(`^${NUM}\\s*(?:-|to)\\s*${NUM}\\s*(.*)$`, "i"));
  if (m) {
    const low = Number(m[1]);
    const high = Number(m[2]);
    if (!(low <= high)) return null;
    return { low, high, lowInclusive: true, highInclusive: true, unit: m[3] };
  }

  m = r.match(new RegExp(`^(<=|≤|<|up\\s*to|upto|less\\s+than)\\s*${NUM}\\s*(.*)$`, "i"));
  if (m) {
    const strict = m[1] === "<" || /less/i.test(m[1]);
    return { low: null, high: Number(m[2]), lowInclusive: true, highInclusive: !strict, unit: m[3] };
  }

  m = r.match(new RegExp(`^(>=|≥|>|more\\s+than|greater\\s+than)\\s*${NUM}\\s*(.*)$`, "i"));
  if (m) {
    const strict = m[1] === ">" || /than/i.test(m[1]);
    return { low: Number(m[2]), high: null, lowInclusive: !strict, highInclusive: true, unit: m[3] };
  }

  return null;
}

export function checkReferenceRange(input: {
  result: string | null;
  unit: string | null;
  reference_range: string | null;
}): RangeCheck {
  if (!input.result) return { status: "unknown", reason: "No result" };
  if (!input.reference_range) return { status: "unknown", reason: "No printed range" };

  const value = parseResult(input.result, input.unit);
  if (value === null) return { status: "unknown", reason: "Result not numeric" };

  const range = parseRange(input.reference_range);
  if (!range) return { status: "unknown", reason: "Range not understood" };

  const rangeUnit = normaliseUnit(range.unit);
  if (rangeUnit && normaliseUnit(input.unit) && rangeUnit !== normaliseUnit(input.unit)) {
    return { status: "unknown", reason: "Units differ" };
  }

  const aboveLow = range.low === null || (range.lowInclusive ? value >= range.low : value > range.low);
  const belowHigh = range.high === null || (range.highInclusive ? value <= range.high : value < range.high);

  return aboveLow && belowHigh
    ? { status: "within", reason: "Within printed range" }
    : { status: "outside", reason: "Outside printed range — review" };
}

