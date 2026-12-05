import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError, readJson } from "@/lib/api";
import { approveDraft } from "@/lib/summary/service";
import { summaryContentSchema } from "@/lib/summary/types";

export const dynamic = "force-dynamic";

/** Nurse approval. Safety warnings must be acknowledged explicitly. Nothing is sent anywhere. */
export async function POST(req: Request, { params }: { params: Promise<{ sid: string }> }) {
  const { sid } = await params;
  const body = z
    .object({ content: summaryContentSchema, acknowledge_warnings: z.boolean().default(false), confirm_reviewed: z.literal(true) })
    .safeParse(await readJson(req));
  if (!body.success) return apiError(400, "VALIDATION", "Confirm that you have reviewed the summary before approving.");
  try {
    const r = await approveDraft(await getStore(), sid, body.data.content, body.data.acknowledge_warnings);
    if ("blocked" in r) {
      return apiError(409, "BLOCKING_ISSUES", "This summary has problems that must be fixed by editing before it can be approved.", r.blocked);
    }
    if ("needsAcknowledgement" in r) {
      return apiError(409, "WARNINGS_NOT_ACKNOWLEDGED", "Check and acknowledge the safety warnings before approving.", r.needsAcknowledgement);
    }
    return NextResponse.json({ ok: true, summary: r.summary });
  } catch (e) {
    return handleStoreError(e, "summaries:approve");
  }
}
