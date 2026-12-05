import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { handleStoreError } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Record that the signed-in nurse reviewed this report. Sends nothing to anyone. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const review = await (await getStore()).acknowledgeReview(id);
    return NextResponse.json({ ok: true, review }, { status: 201 });
  } catch (e) {
    return handleStoreError(e, "reports:review");
  }
}
