/**
 * Rule-based reader for OCR text of a printed lab report — the NO-AI fallback.
 *
 * Used only when the AI cannot be reached. It is deliberately cautious:
 *  - every test row is marked "uncertain", so the nurse must check each one before saving;
 *  - anything it cannot read with confidence is left empty (never guessed);
 *  - rows whose value and printed range do not fit together get a warning, because OCR often
 *    drops decimal points ("1.5 - 4.5" read as "15-45").
 * Shared by browser and server; no dependencies.
 */
import type { Extraction, TestResult } from "./schema";

export const LOCAL_READER_NOTE =
  "Read without AI (text recognition on this device). Check every value, unit and range against the photo.";

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
/** Printed reference range: "12.0 - 15.5", "12.0-15.5", "< 5.7", "> 40", "up to 200". */
const RANGE = new RegExp(String.raw`^(?:(${NUMBER})\s*[-–—]\s*(${NUMBER})|([<>≤≥]=?)\s*(${NUMBER})|(?:up\s*to)\s*(${NUMBER}))$`, "i");
/** Words used for non-numeric results. */
const QUALITATIVE = String.raw`(?:(?:A|B|AB|O)\s+)?(?:Positive|Negative|Non[- ]?Reactive|Reactive|Present|Absent|Nil|Trace|Normal|Abnormal)`;
const ROW_END = /^\s*(\*+\s*)?end of report/i;
const TABLE_HEADER = /\b(test|investigation|parameter)s?\b.*\b(result|value)s?\b/i;
const HEADER_FIELD = /^(patient|name|age|sex|gender|mobile|phone|contact|date|report date|ref\.?|referred|doctor|dr\.?|sample|collected|received|reported|address|uhid|id)\b[^:]{0,20}:/i;

const clean = (s: string) => s.replace(/[|_]+/g, " ").replace(/\s+/g, " ").trim();
const num = (s: string) => Number(s.replace(",", "."));

/** Value of a "Label: value" field, stopping at the next label printed on the same line. */
function field(text: string, labels: string): string | null {
  const re = new RegExp(String.raw`(?:^|\s)(?:${labels})\s*[:\-]\s*(.+?)(?=\s{2,}|\s+(?:Ref\.?\s*Doctor|Referred\s+By|Doctor|Report\s+Date|Date|Age|Sex|Mobile|Phone|Sample)\b\s*[:/]|$)`, "im");
  const m = re.exec(text);
  const v = m?.[1] ? clean(m[1]) : "";
  return v ? v : null;
}

function readPatient(text: string): Extraction["patient"] {
  const ageSex = /\bAge\s*\/\s*Sex\s*[:\-]\s*(\d{1,3})\s*(Y(?:ea)?rs?|Y|M(?:onths?)?|D(?:ays?)?)?\s*\/\s*(Male|Female|M|F|Other)\b/i.exec(text);
  const age = ageSex ? `${ageSex[1]} ${(ageSex[2] ?? "Y").toUpperCase().startsWith("M") ? "M" : (ageSex[2] ?? "Y").toUpperCase().startsWith("D") ? "D" : "Y"}` : field(text, String.raw`Age`);
  const genderRaw = ageSex?.[3] ?? field(text, String.raw`Sex|Gender`);
  const gender = genderRaw ? ({ m: "Male", male: "Male", f: "Female", female: "Female", other: "Other" } as Record<string, string>)[genderRaw.toLowerCase()] ?? null : null;
  const phoneRaw = field(text, String.raw`Mobile|Phone|Contact(?:\s*No\.?)?`);
  const phone = phoneRaw && /^\+?[\d\s-]{10,16}$/.test(phoneRaw) ? phoneRaw : null;
  return { name: field(text, String.raw`Patient\s*Name|Patient|Name`), age, gender, phone };
}

function readDocument(lines: string[], text: string): Extraction["document"] {
  const dateM = /\b(?:Report\s*Date|Date)\s*[:\-]\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/i.exec(text);
  const doctor = field(text, String.raw`Ref\.?\s*Doctor|Referred\s*By|Doctor|Consultant`);
  const lab = lines.find((l) => /\b(lab(oratory)?|diagnostic|hospital|clinic|pathology|health\s*cent(re|er))\b/i.test(l) && !HEADER_FIELD.test(l));
  // Document type: a short ALL-CAPS heading that is not the lab name.
  const headerIdx = lines.findIndex((l) => TABLE_HEADER.test(l));
  const type = lines
    .slice(0, headerIdx > -1 ? headerIdx : lines.length)
    .find((l) => l !== lab && /^[A-Z][A-Z0-9 ()&/,-]{3,60}$/.test(l) && !/\d{3,}/.test(l));
  return { document_type: type ?? null, hospital_or_lab: lab ?? null, report_date: dateM?.[1] ?? null, doctor_name: doctor };
}

/** Split "Haemoglobin 10.4 g/dL 12.0-15.5" into a test row, or null if the line isn't one. */
export function parseRow(line: string): TestResult | null {
  const l = clean(line);
  if (!l || HEADER_FIELD.test(l) || TABLE_HEADER.test(l) || ROW_END.test(l)) return null;

  // Numeric result: name, number, optional unit, optional range.
  const m = new RegExp(String.raw`^([A-Za-z][A-Za-z0-9 ().,'/+-]*?[A-Za-z)])\s+([<>]?\s*${NUMBER})(?:\s+(.*))?$`).exec(l);
  if (m) {
    const [, name, result, rest = ""] = m;
    let unit: string | null = null;
    let range: string | null = null;
    const tail = rest.trim();
    if (tail) {
      // The range is the trailing part that looks like a range; whatever is before it is the unit.
      const parts = tail.split(" ");
      for (let i = 0; i < parts.length; i++) {
        const candidate = parts.slice(i).join(" ");
        if (RANGE.test(candidate)) {
          range = normaliseRange(candidate);
          unit = parts.slice(0, i).join(" ") || null;
          break;
        }
      }
      if (range === null) unit = tail;
      // A "unit" that is really a number means the row was not understood: keep it uncertain but don't guess.
      if (unit && /^\d/.test(unit)) unit = null;
    }
    return { test_name: name.trim(), result: result.replace(/\s+/g, ""), unit, reference_range: range, source_text: l, confidence: "uncertain" };
  }

  // Qualitative result: "Blood Group B Positive", "HBsAg Non-Reactive".
  const q = new RegExp(String.raw`^([A-Za-z][A-Za-z0-9 ().,'/-]*?)\s+(${QUALITATIVE})$`, "i").exec(l);
  if (q) return { test_name: q[1].trim(), result: q[2].trim(), unit: null, reference_range: null, source_text: l, confidence: "uncertain" };
  return null;
}

function normaliseRange(r: string): string {
  const m = RANGE.exec(r.trim());
  if (!m) return r.trim();
  if (m[1] && m[2]) return `${m[1]} - ${m[2]}`;
  if (m[3] && m[4]) return `${m[3]} ${m[4]}`;
  return `up to ${m[5]}`;
}

/**
 * OCR often loses decimal points. If a value is more than 5× away from its printed range, the
 * value or the range was probably misread: say so, so the nurse looks closely.
 */
export function suspiciousRow(t: TestResult): string | null {
  if (!t.result || !t.reference_range) return null;
  const v = num(t.result.replace(/^[<>]/, ""));
  const between = /^(\S+) - (\S+)$/.exec(t.reference_range);
  const bound = /^[<>≤≥]=? (\S+)$/.exec(t.reference_range);
  if (between) {
    const lo = num(between[1]);
    const hi = num(between[2]);
    if (lo > hi) return `${t.test_name}: the range "${t.reference_range}" looks reversed — check it.`;
    if ((lo > 0 && v < lo / 5) || (hi > 0 && v > hi * 5)) return `${t.test_name}: ${t.result} doesn't fit the range "${t.reference_range}" — a decimal point may have been missed. Check the value and range.`;
  } else if (bound) {
    const b = num(bound[1]);
    if (b > 0 && (v < b / 5 || v > b * 5)) return `${t.test_name}: ${t.result} doesn't fit "${t.reference_range}" — a decimal point may have been missed. Check the value and range.`;
  }
  return null;
}

/** Turn OCR text into an extraction for the nurse to verify. Never throws. */
export function parseReportText(ocrText: string): Extraction {
  const lines = ocrText.split(/\r?\n/).map(clean).filter(Boolean);
  const text = ocrText.replace(/\r/g, "");

  // Rows: lines after the table header (or every line if there is none), until "End of report".
  const headerIdx = lines.findIndex((l) => TABLE_HEADER.test(l));
  const tests: TestResult[] = [];
  for (const line of lines.slice(headerIdx + 1)) {
    if (ROW_END.test(line)) break;
    const row = parseRow(line);
    if (row) tests.push(row);
  }

  const notes = [LOCAL_READER_NOTE];
  for (const t of tests) {
    const warning = suspiciousRow(t);
    if (warning) notes.push(warning);
  }
  if (!tests.length) notes.push("No test results could be recognised. Enter them by hand from the photo.");

  return { patient: readPatient(text), document: readDocument(lines, text), tests, extraction_notes: notes };
}
