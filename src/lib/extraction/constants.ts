// Shared by client and server. Contains no secrets.
// Vercel rejects request bodies over 4.5 MB; photos are shrunk in the browser first (image-prep.ts).
export const MAX_UPLOAD_MB = 4;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export const ACCEPTED_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;
export const ACCEPT_ATTR = ".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf";
