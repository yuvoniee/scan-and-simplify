import type { Gender } from "./types";

/** "34 Y", "34 yrs", "34" → 34. Anything else (e.g. "8 M" months, "34/F") → null unless clearly years. */
export function parsePrintedAge(age: string | null | undefined): number | null {
  if (!age) return null;
  const m = age.trim().match(/^(\d{1,3})\s*(y|yr|yrs|year|years)?\.?\b/i);
  if (!m) return null;
  const rest = age.trim().slice(m[0].length).trim();
  // Reject "8 M" (months), "6 D" (days) etc.
  if (!m[2] && /^(m|mo|mon|months?|d|days?|w|wks?|weeks?)\b/i.test(rest)) return null;
  const n = Number(m[1]);
  return n <= 120 ? n : null;
}

export function parsePrintedGender(g: string | null | undefined): Gender | null {
  const s = (g ?? "").trim().toLowerCase();
  if (/^(f|female|woman|girl)$/.test(s)) return "female";
  if (/^(m|male|man|boy)$/.test(s)) return "male";
  if (/^(o|other|transgender|tg)$/.test(s)) return "other";
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Parse a printed report date into YYYY-MM-DD. Indian reports use day-first order,
 * so "05/11/2026" is 5 Nov. Returns null if the date is not clearly valid.
 */
export function parsePrintedDate(d: string | null | undefined): string | null {
  if (!d) return null;
  const s = d.trim();
  let y: number, mo: number, day: number;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) [y, mo, day] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) [day, mo, y] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/^(\d{1,2})[\s\-/.]*([A-Za-z]{3})[A-Za-z]*[\s\-/.,]*(\d{2,4})/))) {
    day = +m[1];
    mo = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    y = +m[3];
  } else return null;
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, mo - 1, day));
  if (mo < 1 || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== day || y < 1950 || y > 2100) return null;
  return date.toISOString().slice(0, 10);
}
