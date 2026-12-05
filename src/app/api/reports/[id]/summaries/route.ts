import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError, readJson } from "@/lib/api";
import { generateDraftForReport } from "@/lib/summary/service";
import { SummaryGenerationError } from "@/lib/summary/generate";
import { LANGUAGES } from "@/lib/summary/types";
import { checkSummary } from "@/lib/summary/validate";
import { ENABLED_LANGUAGES } from "@/lib/summary/produce";
import { summaryModel } from "@/lib/summary/generate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

/** All summary revisions for the report, with current safety warnings per draft. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    const summaries = await (await getStore()).listSummaries(id);
    const model = summaryModel();
    return NextResponse.json({ ok: true, model, enabled_languages: ENABLED_LANGUAGES, summaries: summaries.map((s) => ({ ...s, warnings: s.status === "draft" ? checkSummary(s.content, s.facts, s.language) : [] })) });
  } catch (e) {
    return handleStoreError(e, "summaries:list");
  }
}

/** Generate a new draft with the local model (Ollama). */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = z.object({ language: z.enum(LANGUAGES), mode: z.enum(["template", "ai"]).default("template") }).safeParse(await readJson(req));
  if (!body.success) return apiError(400, "VALIDATION", "Choose English, Kannada or Hindi.");
  try {
    const { summary, warnings, fallback } = await generateDraftForReport(await getStore(), id, body.data.language, body.data.mode, req.signal);
    if (fallback) console.warn(`[summaries:generate] AI failed (${fallback.code}); used template`);
    return NextResponse.json({ ok: true, summary: { ...summary, warnings }, fallback }, { status: 201 });
  } catch (e) {
    if (e instanceof Error && e.name === "SummaryGenerationError") {
      const err = e as SummaryGenerationError;
      console.warn(`[summaries:generate] ${err.code}`); // code only — never report content
      const status = { OLLAMA_UNAVAILABLE: 503, MODEL_NOT_FOUND: 503, TIMEOUT: 504, LANGUAGE_NOT_SUPPORTED: 422, FAILED_SAFETY_CHECKS: 502, INVALID_MODEL_RESPONSE: 502, POOR_LANGUAGE_OUTPUT: 502 }[err.code];
      return apiError(status, err.code, err.message, err.issues.length ? err.issues : undefined);
    }
    return handleStoreError(e, "summaries:generate");
  }
}
