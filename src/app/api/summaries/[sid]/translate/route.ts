import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError, readJson } from "@/lib/api";
import { translateSummary } from "@/lib/translation/summary";
import type { TranslationError } from "@/lib/translation/mymemory";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Machine-translate an English summary into Kannada or Hindi via MyMemory (server-side).
 * Not saved; not medically verified. Medical values are protected and checked.
 */
export async function POST(req: Request, { params }: { params: Promise<{ sid: string }> }) {
  const { sid } = await params;
  const body = z.object({ language: z.enum(["kn", "hi"]) }).safeParse(await readJson(req));
  if (!body.success) return apiError(400, "VALIDATION", "Choose Kannada or Hindi.");
  try {
    const summary = await (await getStore()).getSummary(sid);
    if (!summary) return apiError(404, "NOT_FOUND", "Summary not found.");
    if (summary.language !== "en") return apiError(400, "VALIDATION", "Only English summaries can be translated.");
    const content = await translateSummary(summary.content, summary.facts, body.data.language);
    return NextResponse.json({ ok: true, language: body.data.language, content, machine_translated: true, source_updated_at: summary.updated_at });
  } catch (e) {
    if (e instanceof Error && e.name === "TranslationError") {
      const err = e as TranslationError;
      console.warn(`[translate] ${err.code}`); // code only — never content
      return apiError(err.code === "RATE_LIMITED" ? 429 : err.code === "VALUES_ALTERED" ? 422 : 502, err.code, err.message);
    }
    return handleStoreError(e, "summaries:translate");
  }
}
