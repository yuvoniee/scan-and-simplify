import "server-only";
import { StoreError, type PatientStore } from "@/lib/store/types";
import { translateSummary } from "@/lib/translation/summary";
import type { Language } from "@/lib/summary/types";
import { buildShareMessage, buildWhatsAppUrl, maskWhatsAppNumber, MAX_WA_URL_LENGTH, normalizeWhatsAppNumber } from "./message";

export interface ShareRequest {
  language: Language;
  /** Preview only: build the message, record nothing, no number needed. */
  dry_run?: boolean;
  phone?: string;
  number_confirmed?: boolean;
  consent?: boolean;
  /** Required for Kannada/Hindi: the nurse reviewed the machine translation of the approved summary. */
  translation_reviewed?: boolean;
}

export class ShareError extends Error {
  constructor(public code: "VALIDATION" | "CONSENT_REQUIRED" | "NOT_APPROVED" | "TOO_LONG", message: string) {
    super(message);
    this.name = "ShareError";
  }
}

/**
 * Prepare a WhatsApp click-to-chat link for a NURSE-APPROVED English summary
 * (optionally machine-translated to Kannada/Hindi from that approved text).
 * Never sends anything: the nurse reviews and presses Send in WhatsApp.
 */
export async function prepareWhatsAppShare(store: PatientStore, summaryId: string, req: ShareRequest) {
  const summary = await store.getSummary(summaryId);
  if (!summary) throw new StoreError("NOT_FOUND", "Summary not found.");
  if (summary.status !== "approved" || summary.language !== "en") {
    throw new ShareError("NOT_APPROVED", "Only a nurse-approved summary can be shared. Approve the summary first.");
  }
  const patient = await store.getPatient(summary.patient_id);
  if (!patient) throw new StoreError("NOT_FOUND", "Patient not found.");

  const machineTranslated = req.language !== "en";
  // Validate the recipient and confirmations first (no translation call for a rejected request).
  let number: Extract<ReturnType<typeof normalizeWhatsAppNumber>, { ok: true }> | null = null;
  if (!req.dry_run) {
    const n = normalizeWhatsAppNumber(req.phone);
    if (!n.ok) throw new ShareError("VALIDATION", n.error);
    if (req.number_confirmed !== true) throw new ShareError("CONSENT_REQUIRED", "Confirm that this is the patient's WhatsApp number.");
    if (req.consent !== true) throw new ShareError("CONSENT_REQUIRED", "Confirm that the patient agreed to receive this summary on WhatsApp.");
    if (machineTranslated && req.translation_reviewed !== true) {
      throw new ShareError("CONSENT_REQUIRED", "Confirm that you have reviewed the machine translation before sharing.");
    }
    number = n;
  }

  const content = req.language === "en" ? summary.content : await translateSummary(summary.content, summary.facts, req.language);
  const message = buildShareMessage({ patientName: patient.full_name, language: req.language, content, facts: summary.facts });
  if (!number) return { message, machine_translated: machineTranslated, patient_name: patient.full_name, registered_phone: patient.phone, revision: summary.revision };

  const url = buildWhatsAppUrl(number.digits, message);
  if (url.length > MAX_WA_URL_LENGTH) throw new ShareError("TOO_LONG", "This summary is too long for a WhatsApp link. Share the English version or shorten the approved summary.");

  const masked = maskWhatsAppNumber(number.digits);
  const { share_id } = await store.recordWhatsAppShare(summaryId, masked, req.language);
  return { url, message, machine_translated: machineTranslated, phone_display: number.display, share_id };
}
