import "server-only";
import { createHash } from "node:crypto";

/**
 * Minimal server-side MyMemory client (https://mymemory.translated.net/doc/spec.php).
 * Free service: ~5,000 characters/day anonymously (more if MYMEMORY_EMAIL is set).
 * Only text with protected values already replaced by [[n]] placeholders is sent.
 */
export type TargetLang = "kn" | "hi";
export type TranslationErrorCode = "RATE_LIMITED" | "UNAVAILABLE" | "BAD_RESPONSE" | "VALUES_ALTERED";

export class TranslationError extends Error {
  constructor(public code: TranslationErrorCode, message: string) {
    super(message);
    this.name = "TranslationError";
  }
}

const endpoint = () => process.env.MYMEMORY_URL || "https://api.mymemory.translated.net/get";
const MAX_BYTES = 450; // MyMemory limit is 500 bytes per request
const cache = new Map<string, string>(); // in-memory, per server process
const CACHE_MAX = 1000;

/** Split into sentence groups that fit the per-request limit. */
export function chunk(text: string, maxBytes = MAX_BYTES): string[] {
  const bytes = (s: string) => Buffer.byteLength(s, "utf8");
  const sentences = text.match(/[^.!?]+[.!?]+(\s+|$)|[^.!?]+$/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (bytes(cur + s) <= maxBytes) cur += s;
    else {
      if (cur.trim()) out.push(cur.trim());
      if (bytes(s) <= maxBytes) cur = s;
      else {
        // Very long sentence: split on spaces.
        let piece = "";
        for (const w of s.split(/(\s+)/)) {
          if (bytes(piece + w) > maxBytes && piece.trim()) {
            out.push(piece.trim());
            piece = "";
          }
          piece += w;
        }
        cur = piece;
      }
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

async function translateChunk(q: string, target: TargetLang): Promise<string> {
  const key = createHash("sha256").update(`${target}\u0000${q}`).digest("hex");
  const hit = cache.get(key);
  if (hit !== undefined) return hit;

  const params = new URLSearchParams({ q, langpair: `en|${target}` });
  if (process.env.MYMEMORY_EMAIL) params.set("de", process.env.MYMEMORY_EMAIL);
  let res: Response;
  try {
    res = await fetch(`${endpoint()}?${params}`, { signal: AbortSignal.timeout(Number(process.env.MYMEMORY_TIMEOUT_MS) || 15_000), cache: "no-store" });
  } catch {
    throw new TranslationError("UNAVAILABLE", "The translation service could not be reached.");
  }
  if (res.status === 429) throw new TranslationError("RATE_LIMITED", "The free translation limit has been reached. Try again later.");
  let j: { responseStatus?: number | string; responseData?: { translatedText?: string }; quotaFinished?: boolean; responseDetails?: string };
  try {
    j = await res.json();
  } catch {
    throw new TranslationError("BAD_RESPONSE", "The translation service returned an unreadable response.");
  }
  const status = Number(j.responseStatus);
  const text = j.responseData?.translatedText ?? "";
  if (j.quotaFinished || status === 429 || /YOU USED ALL AVAILABLE FREE TRANSLATIONS/i.test(text)) {
    throw new TranslationError("RATE_LIMITED", "The free daily translation limit has been reached. Try again later.");
  }
  if (!res.ok || status !== 200 || !text.trim() || /^(MYMEMORY WARNING|INVALID|QUERY LENGTH LIMIT)/i.test(text)) {
    throw new TranslationError("BAD_RESPONSE", "The translation service could not translate this text.");
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, text);
  return text;
}

/** Translate (already protected) English text, chunk by chunk, in order. */
export async function translateProtected(text: string, target: TargetLang): Promise<string> {
  if (!text.trim()) return text;
  const parts: string[] = [];
  for (const c of chunk(text)) parts.push(await translateChunk(c, target)); // sequential: gentle on the free API
  return parts.join(" ");
}

export function clearTranslationCache() {
  cache.clear();
}
