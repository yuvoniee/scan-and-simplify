/**
 * WhatsApp click-to-chat helpers (https://wa.me/<number>?text=<message>). Pure functions.
 * The nurse reviews the pre-filled message in WhatsApp and presses Send — nothing is sent automatically.
 */
import { normalizeIndianPhone } from "@/lib/patients/phone";
import { IMPORTANT_NOTE, NOT_PRINTED, SECTION_TITLE, SEVERITY_TEXT } from "@/lib/summary/i18n";
import type { Language, SummaryContent, SummaryFacts } from "@/lib/summary/types";

export type WhatsAppNumber = { ok: true; digits: string; display: string } | { ok: false; error: string };

/**
 * Validate a WhatsApp number. India (+91) is the default when no country code is given.
 * Returns the digits wa.me expects (country code + number, no "+").
 */
export function normalizeWhatsAppNumber(input: string | null | undefined): WhatsAppNumber {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: false, error: "Enter the patient's WhatsApp number." };
  if (/[^\d\s()+\-.]/.test(raw)) return { ok: false, error: "The number can only contain digits, spaces, + and -." };
  const international = raw.startsWith("+") || raw.startsWith("00");
  const digits = raw.replace(/\D/g, "").replace(/^00/, "");

  if (!international || digits.startsWith("91")) {
    // Indian number (default country): reuse the app's Indian mobile rules.
    const national = international ? digits.slice(2) : digits;
    const r = normalizeIndianPhone(national);
    if (!r.ok || !r.value) return { ok: false, error: r.ok ? "Enter the patient's WhatsApp number." : r.error };
    return { ok: true, digits: `91${r.value}`, display: `+91 ${r.value.slice(0, 5)} ${r.value.slice(5)}` };
  }
  // Other country codes: E.164 = up to 15 digits, country code cannot start with 0.
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) {
    return { ok: false, error: "Enter a valid international number with country code (e.g. +44 7911 123456)." };
  }
  return { ok: true, digits, display: `+${digits}` };
}

export function maskWhatsAppNumber(digits: string) {
  return digits.length > 6 ? `+${digits.slice(0, 2)}${"x".repeat(digits.length - 6)}${digits.slice(-4)}` : "+xxxx";
}

/**
 * Patient message. Deliberately minimal: no Patient ID, phone, address, doctor or lab address.
 * Values/units/ranges/statuses come from the verified facts; text from the approved summary.
 */
export function buildShareMessage(input: { patientName: string; language: Language; content: SummaryContent; facts: SummaryFacts }): string {
  const { patientName, language: l, content, facts } = input;
  const t = SECTION_TITLE[l];
  const results = facts.results.map(
    (r) => `• ${r.test_name}: ${r.result ?? "—"}${r.unit ? ` ${r.unit}` : ""} (${r.reference_range ?? NOT_PRINTED[l]}) — ${SEVERITY_TEXT[l][r.severity]}`
  );
  const lines = [
    `Hello ${patientName.trim()},`,
    "Your medical report has been reviewed by the healthcare staff.",
    "Your patient-friendly report summary is ready.",
    "",
    facts.report_date ? `*${t.results}* (${facts.report_date})` : `*${t.results}*`,
    ...results,
    "",
    `*${t.attention}*`,
    content.attention,
    "",
    `*${t.normal}*`,
    content.normal,
    "",
    `*${t.understanding}*`,
    content.understanding,
    "",
    `_${IMPORTANT_NOTE[l]}_`,
    "",
    "Please contact your healthcare provider if you have questions.",
    "Thank you.",
  ];
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Conservative limit so the link opens reliably in browsers and WhatsApp. */
export const MAX_WA_URL_LENGTH = 15_000;

export function buildWhatsAppUrl(digits: string, message: string): string {
  if (!/^\d{8,15}$/.test(digits)) throw new Error("Invalid WhatsApp number.");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
