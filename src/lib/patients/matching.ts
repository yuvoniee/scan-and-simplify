/**
 * Patient search & match SUGGESTIONS. Pure functions — no storage.
 * Matches are never applied automatically; a nurse must choose.
 */
import { normalizeIndianPhone } from "./phone";
import { patientAge, type Patient } from "./types";

const TITLES = new Set(["mr", "mrs", "ms", "miss", "smt", "shri", "sri", "kum", "kumari", "dr", "master", "baby", "late"]);

export function normalizeName(name: string): string[] {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !TITLES.has(t));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

function tokenSim(a: string, b: string): number {
  if (a === b) return 1;
  // Initials: "k" vs "kumar"
  if (a.length === 1 || b.length === 1) return a[0] === b[0] ? 0.8 : 0;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}

/** 0..1 similarity, order-insensitive ("Selvam Murugan" ≈ "Murugan Selvam"). */
export function nameSimilarity(a: string, b: string): number {
  const ta = normalizeName(a);
  const tb = normalizeName(b);
  if (!ta.length || !tb.length) return 0;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const used = new Set<number>();
  let total = 0;
  for (const t of short) {
    let best = 0;
    let bestIdx = -1;
    long.forEach((u, i) => {
      if (used.has(i)) return;
      const s = tokenSim(t, u);
      if (s > best) [best, bestIdx] = [s, i];
    });
    if (bestIdx >= 0) used.add(bestIdx);
    total += best;
  }
  // Penalise extra unmatched tokens lightly.
  return (total / short.length) * (0.85 + 0.15 * (short.length / long.length));
}

export type MatchReason = "same_phone" | "same_name" | "similar_name" | "similar_age" | "same_gender";

export interface MatchSuggestion {
  patient_id: string;
  score: number;
  reasons: MatchReason[];
}

export const REASON_LABEL: Record<MatchReason, string> = {
  same_phone: "Same phone number",
  same_name: "Same name",
  similar_name: "Similar name",
  similar_age: "Similar age",
  same_gender: "Same gender",
};

/** Suggest possible existing patients for a report or a new registration. */
export function suggestMatches(
  patients: Patient[],
  probe: { name?: string | null; age?: number | null; gender?: string | null; phone?: string | null }
): MatchSuggestion[] {
  const phone = normalizeIndianPhone(probe.phone ?? null);
  const probePhone = phone.ok ? phone.value : null;
  const out: MatchSuggestion[] = [];

  for (const p of patients) {
    const reasons: MatchReason[] = [];
    let score = 0;
    const phoneMatch = !!probePhone && p.phone === probePhone;
    if (phoneMatch) {
      reasons.push("same_phone");
      score += 0.5;
    }
    const sim = probe.name ? nameSimilarity(probe.name, p.full_name) : 0;
    if (sim >= 0.97) {
      reasons.push("same_name");
      score += 0.4;
    } else if (sim >= 0.75) {
      reasons.push("similar_name");
      score += 0.25 * sim;
    }
    // Age/gender only support a phone or name match; they never create a match alone.
    if (!phoneMatch && sim < 0.75) continue;
    const age = patientAge(p);
    if (probe.age != null && age != null && Math.abs(age - probe.age) <= 2) {
      reasons.push("similar_age");
      score += 0.1;
    }
    if (probe.gender && p.gender && probe.gender === p.gender) {
      reasons.push("same_gender");
      score += 0.05;
    }
    out.push({ patient_id: p.patient_id, score: Math.round(score * 100) / 100, reasons });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Free-text register search: patient ID, phone digits, or name. */
export function searchPatients(patients: Patient[], query: string): Patient[] {
  const q = query.trim();
  if (!q) return patients;
  const upper = q.toUpperCase().replace(/\s+/g, "");
  // "P-…" is always an ID query (IDs may be all letters, e.g. P-ABCDEFGH); "P…" without a
  // hyphen only if it contains a digit, so a name like "Priya" isn't mistaken for an ID.
  if (/^P-[0-9A-Z]{2,}$/.test(upper) || (/^P[0-9A-Z]{2,}$/.test(upper) && /\d/.test(upper))) {
    const id = upper.startsWith("P-") ? upper : `P-${upper.slice(1)}`;
    const hits = patients.filter((p) => p.patient_id.startsWith(id));
    if (hits.length) return hits;
  }
  const digits = q.replace(/[\s\-+()]/g, "");
  if (/^\d{3,}$/.test(digits)) {
    const norm = normalizeIndianPhone(digits);
    const needle = norm.ok && norm.value ? norm.value : digits;
    return patients.filter((p) => p.phone?.includes(needle));
  }
  const lower = q.toLowerCase();
  return patients
    .map((p) => ({ p, s: p.full_name.toLowerCase().includes(lower) ? 1 : nameSimilarity(q, p.full_name) }))
    .filter((x) => x.s >= 0.7)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.p);
}
