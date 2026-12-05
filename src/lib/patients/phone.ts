/**
 * Indian mobile number normalisation.
 * Accepts "+91 98765-43210", "09876543210", "919876543210", "98765 43210".
 * Returns the 10-digit national number, or an error. Phone is a search/contact
 * identifier only — never a patient key.
 */
export type PhoneResult = { ok: true; value: string | null } | { ok: false; error: string };

export function normalizeIndianPhone(input: string | null | undefined): PhoneResult {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: true, value: null };
  if (/[^\d\s()+\-.]/.test(raw)) return { ok: false, error: "Phone number can only contain digits, spaces, + and -." };

  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 13 && digits.startsWith("091")) digits = digits.slice(3);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);

  if (digits.length !== 10) return { ok: false, error: "Enter a 10-digit mobile number (with or without +91)." };
  if (!/^[6-9]/.test(digits)) return { ok: false, error: "Indian mobile numbers start with 6, 7, 8 or 9." };
  return { ok: true, value: digits };
}

/** "9876543210" → "98xxxxxx10" */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "No phone";
  return phone.length < 6 ? "xxxx" : `${phone.slice(0, 2)}xxxxxx${phone.slice(-2)}`;
}

/** "9876543210" → "98765 43210" */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "Not recorded";
  return phone.length === 10 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}
