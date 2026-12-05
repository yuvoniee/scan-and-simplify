/**
 * Private local document storage: <data dir>/documents/<patient_id>/<report_id>.<ext>
 * Outside /public, so there are no public URLs; files are only served through an
 * authenticated API route. Existing files are never overwritten.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, rmdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { MAX_UPLOAD_BYTES } from "@/lib/extraction/constants";
import { dataDir } from "@/lib/data-dir";

export const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };

export function documentsRoot() {
  return process.env.DOCUMENTS_DIR ? path.resolve(process.env.DOCUMENTS_DIR) : path.join(dataDir(), "documents");
}

export class StorageError extends Error {
  constructor(public code: "VALIDATION" | "EXISTS" | "NOT_FOUND", message: string) {
    super(message);
    this.name = "StorageError";
  }
}

/** Real type from the file's first bytes; never trust the browser-supplied type. */
export function sniffMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "application/pdf" | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "application/pdf";
  return null;
}

const PATH_RE = /^P-[0-9A-HJKMNP-TV-Z]{8}\/R-[0-9A-HJKMNP-TV-Z]{8}\.(jpg|png|pdf)$/;

/** Relative storage path built only from validated IDs (no user-supplied names). */
export function documentPath(patientId: string, reportId: string, mime: string): string {
  const ext = EXT[mime];
  const rel = `${patientId}/${reportId}.${ext}`;
  if (!ext || !PATH_RE.test(rel)) throw new StorageError("VALIDATION", "Invalid document path.");
  return rel;
}

/** Resolve inside the storage root; refuses anything that escapes it (path traversal). */
export function resolveSafe(rel: string): string {
  if (!PATH_RE.test(rel)) throw new StorageError("VALIDATION", "Invalid document path.");
  const root = documentsRoot();
  const full = path.resolve(root, rel);
  if (!full.startsWith(root + path.sep)) throw new StorageError("VALIDATION", "Invalid document path.");
  return full;
}

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export async function saveDocument(patientId: string, reportId: string, bytes: Uint8Array, declaredMime: string) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) throw new StorageError("VALIDATION", "File is empty or too large.");
  const mime = sniffMime(bytes);
  if (!mime || mime !== declaredMime) throw new StorageError("VALIDATION", "File content does not match an allowed type (JPG, PNG, PDF).");
  const rel = documentPath(patientId, reportId, mime);
  const full = resolveSafe(rel);
  await mkdir(path.dirname(full), { recursive: true });
  try {
    await writeFile(full, bytes, { flag: "wx" }); // fail if it exists — never overwrite
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new StorageError("EXISTS", "A document already exists at this path.");
    throw e;
  }
  return { path: rel, mime, size: bytes.byteLength, sha256: sha256(bytes) };
}

export async function readDocument(rel: string): Promise<Uint8Array> {
  try {
    return new Uint8Array(await readFile(resolveSafe(rel)));
  } catch (e) {
    if (e instanceof StorageError) throw e;
    throw new StorageError("NOT_FOUND", "Document not found.");
  }
}

/** Cleanup only for a file whose database save failed. */
export async function removeUnlinkedDocument(rel: string) {
  await unlink(resolveSafe(rel)).catch(() => {});
}

/* ---------------- safe deletion (used when a patient is deleted) ---------------- */

export interface StagedDeletion {
  dir: string;
  moved: { rel: string; staged: string }[];
  missing: string[];
}

/**
 * Move a patient's documents into a private trash folder before the database delete.
 * Only paths that (1) pass the strict path pattern and (2) belong to this patient's folder
 * are touched — nothing from the browser, nothing belonging to another patient.
 */
export async function stageDocumentsForDeletion(patientId: string, rels: string[]): Promise<StagedDeletion> {
  const root = documentsRoot();
  const dir = path.join(root, ".trash", `${patientId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const staged: StagedDeletion = { dir, moved: [], missing: [] };
  await mkdir(dir, { recursive: true });
  try {
    for (const rel of rels) {
      const full = resolveSafe(rel);
      if (!rel.startsWith(`${patientId}/`)) throw new StorageError("VALIDATION", "Document does not belong to this patient.");
      const target = path.join(dir, path.basename(full));
      try {
        await rename(full, target);
        staged.moved.push({ rel, staged: target });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") staged.missing.push(rel);
        else throw e;
      }
    }
  } catch (e) {
    await restoreStagedDocuments(staged);
    throw e;
  }
  return staged;
}

/** Undo staging (database delete failed): put every file back where it was. */
export async function restoreStagedDocuments(s: StagedDeletion) {
  for (const m of s.moved) {
    const full = resolveSafe(m.rel);
    await mkdir(path.dirname(full), { recursive: true });
    await rename(m.staged, full).catch(() => {});
  }
  await rm(s.dir, { recursive: true, force: true }).catch(() => {});
}

/** Permanently remove staged files (database delete succeeded). Returns false if cleanup failed. */
export async function purgeStagedDocuments(s: StagedDeletion): Promise<boolean> {
  try {
    await rm(s.dir, { recursive: true, force: true });
    // Remove the patient's now-empty folder (ignore if not empty / missing).
    const patientDir = s.moved[0] ? path.dirname(resolveSafe(s.moved[0].rel)) : null;
    if (patientDir) await rmdir(patientDir).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
