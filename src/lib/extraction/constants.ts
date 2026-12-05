// Shared by client and server. Contains no secrets.
export const MAX_UPLOAD_MB = 10;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export const ACCEPTED_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;
export const ACCEPT_ATTR = ".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf";
