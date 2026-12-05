import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError, readJson } from "@/lib/api";
import { summaryContentSchema } from "@/lib/summary/types";
import { checkSummary } from "@/lib/summary/validate";

export const dynamic = "force-dynamic";

/** Save nurse edits to a DRAFT. Approved revisions are immutable. */
export async function PATCH(req: Request, { params }: { params: Promise<{ sid: string }> }) {
  const { sid } = await params;
  const body = z.object({ content: summaryContentSchema }).safeParse(await readJson(req));
  if (!body.success) return apiError(400, "VALIDATION", "Invalid summary text (each section up to 2500 characters).");
  try {
    const summary = await (await getStore()).updateSummaryDraft(sid, body.data.content);
    return NextResponse.json({ ok: true, summary: { ...summary, warnings: checkSummary(summary.content, summary.facts, summary.language) } });
  } catch (e) {
    return handleStoreError(e, "summaries:edit");
  }
}
