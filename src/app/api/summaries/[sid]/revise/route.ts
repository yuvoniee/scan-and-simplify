import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { handleStoreError } from "@/lib/api";
import { reviseApproved } from "@/lib/summary/service";
import { checkSummary } from "@/lib/summary/validate";

export const dynamic = "force-dynamic";

/** Copy an approved summary into a new editable draft revision. */
export async function POST(_req: Request, { params }: { params: Promise<{ sid: string }> }) {
  const { sid } = await params;
  try {
    const summary = await reviseApproved(await getStore(), sid);
    return NextResponse.json({ ok: true, summary: { ...summary, warnings: checkSummary(summary.content, summary.facts, summary.language) } }, { status: 201 });
  } catch (e) {
    return handleStoreError(e, "summaries:revise");
  }
}
