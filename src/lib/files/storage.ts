/**
 * Private document storage: <patient_id>/<report_id>.<ext>
 * Production: private Supabase Storage bucket "reports" (no public URLs; files are only
 * served through an authenticated API route). Tests: a local folder when DOCUMENTS_DIR is set.
 * Existing files are never overwritten.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { MAX_UPLOAD_BYTES } from "@/lib/extraction/constants";

export const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
export const BUCKET = "reports";

export class StorageError extends Error {
  constructor(public code: "VALIDATION" | "EXISTS" | "NOT_FOUND", message: string) {
    super(message);
    this.name = "StorageError";
  }
}

/* ---------------- backend: Supabase Storage, or a local folder for tests ---------------- */

interface Backend {
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>; // throws EXISTS if present
  get(key: string): Promise<Uint8Array>; // throws NOT_FOUND
  move(from: string, to: string): Promise<boolean>; // false if `from` is missing
  remove(keys: string[]): Promise<void>;
}

function localBackend(root: string): Backend {
  const full = (k: string) => path.join(root, ...k.split("/"));
  return {
    async put(k, bytes) {
      await mkdir(path.dirname(full(k)), { recursive: true });
      try {
        await writeFile(full(k), bytes, { flag: "wx" });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new StorageError("EXISTS", "A document already exists at this path.");
        throw e;
      }
    },
    async get(k) {
      try {
        return new Uint8Array(await readFile(full(k)));
      } catch {
        throw new StorageError("NOT_FOUND", "Document not found.");
      }
    },
    async move(from, to) {
      await mkdir(path.dirname(full(to)), { recursive: true });
      try {
        await rename(full(from), full(to));
        return true;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
        throw e;
      }
    },
    async remove(keys) {
      for (const k of keys) await rm(full(k), { force: true });
    },
  };
}

async function supabaseBackend(): Promise<Backend> {
  const { supabaseAdmin } = await import("@/lib/supabase/admin");
  const bucket = () => supabaseAdmin().storage.from(BUCKET);
  return {
    async put(k, bytes, mime) {
      const { error } = await bucket().upload(k, bytes, { contentType: mime, upsert: false });
      if (error) {
        if (/exists|duplicate/i.test(error.message)) throw new StorageError("EXISTS", "A document already exists at this path.");
        throw new Error(`Storage upload failed: ${error.message}`);
      }
    },
    async get(k) {
      const { data, error } = await bucket().download(k);
      if (error || !data) throw new StorageError("NOT_FOUND", "Document not found.");
      return new Uint8Array(await data.arrayBuffer());
    },
    async move(from, to) {
      const { error } = await bucket().move(from, to);
      if (!error) return true;
      if (/not.?found/i.test(error.message)) return false;
      throw new Error(`Storage move failed: ${error.message}`);
    },
    async remove(keys) {
      if (!keys.length) return;
      const { error } = await bucket().remove(keys);
      if (error) throw new Error(`Storage remove failed: ${error.message}`);
    },
  };
}

function backend(): Promise<Backend> {
  const dir = process.env.DOCUMENTS_DIR;
  return dir ? Promise.resolve(localBackend(path.resolve(dir))) : supabaseBackend();
}

/* ---------------- validation ---------------- */

/** Real type from the file's first bytes; never trust the browser-supplied type. */
export function sniffMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "application/pdf" | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "application/pdf";
  return null;
}

const PATH_RE = /^P-[0-9A-HJKMNP-TV-Z]{8}\/R-[0-9A-HJKMNP-TV-Z]{8}\.(jpg|png|pdf)$/;

/** Storage key built only from validated IDs (no user-supplied names). */
export function documentPath(patientId: string, reportId: string, mime: string): string {
  const ext = EXT[mime];
  const rel = `${patientId}/${reportId}.${ext}`;
  if (!ext || !PATH_RE.test(rel)) throw new StorageError("VALIDATION", "Invalid document path.");
  return rel;
}

/** Only keys matching the strict pattern are ever read, written or moved. */
function checked(rel: string): string {
  if (!PATH_RE.test(rel)) throw new StorageError("VALIDATION", "Invalid document path.");
  return rel;
}

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export async function saveDocument(patientId: string, reportId: string, bytes: Uint8Array, declaredMime: string) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) throw new StorageError("VALIDATION", "File is empty or too large.");
  const mime = sniffMime(bytes);
  if (!mime || mime !== declaredMime) throw new StorageError("VALIDATION", "File content does not match an allowed type (JPG, PNG, PDF).");
  const rel = documentPath(patientId, reportId, mime);
  await (await backend()).put(rel, bytes, mime);
  return { path: rel, mime, size: bytes.byteLength, sha256: sha256(bytes) };
}

export async function readDocument(rel: string): Promise<Uint8Array> {
  return (await backend()).get(checked(rel));
}

/** Cleanup only for a file whose database save failed. */
export async function removeUnlinkedDocument(rel: string) {
  await (await backend()).remove([checked(rel)]).catch(() => {});
}

/* ---------------- safe deletion (used when a patient is deleted) ---------------- */

export interface StagedDeletion {
  dir: string; // trash prefix
  moved: { rel: string; staged: string }[];
  missing: string[];
}

/**
 * Move a patient's documents under a private trash prefix before the database delete.
 * Only keys that (1) pass the strict pattern and (2) belong to this patient are touched.
 */
export async function stageDocumentsForDeletion(patientId: string, rels: string[]): Promise<StagedDeletion> {
  const b = await backend();
  const dir = `trash/${patientId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const staged: StagedDeletion = { dir, moved: [], missing: [] };
  try {
    for (const rel of rels) {
      checked(rel);
      if (!rel.startsWith(`${patientId}/`)) throw new StorageError("VALIDATION", "Document does not belong to this patient.");
      const target = `${dir}/${rel.split("/")[1]}`;
      if (await b.move(rel, target)) staged.moved.push({ rel, staged: target });
      else staged.missing.push(rel);
    }
  } catch (e) {
    await restoreStagedDocuments(staged);
    throw e;
  }
  return staged;
}

/** Undo staging (database delete failed): put every file back where it was. */
export async function restoreStagedDocuments(s: StagedDeletion) {
  const b = await backend();
  for (const m of s.moved) await b.move(m.staged, m.rel).catch(() => {});
}

/** Permanently remove staged files (database delete succeeded). Returns false if cleanup failed. */
export async function purgeStagedDocuments(s: StagedDeletion): Promise<boolean> {
  try {
    await (await backend()).remove(s.moved.map((m) => m.staged));
    return true;
  } catch {
    return false;
  }
}
