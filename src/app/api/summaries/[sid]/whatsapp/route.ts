import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError, readJson } from "@/lib/api";
import { prepareWhatsAppShare, type ShareError } from "@/lib/whatsapp/share";
import type { TranslationError } from "@/lib/translation/mymemory";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
  language: z.enum(["en", "kn", "hi"]),
  dry_run: z.boolean().optional(),
  phone: z.string().max(30).optional(),
  number_confirmed: z.boolean().optional(),
  consent: z.boolean().optional(),
  translation_reviewed: z.boolean().optional(),
});

/**
 * Preview (dry_run) or prepare a WhatsApp click-to-chat link for an APPROVED summary.
 * Patient data travels in the request body only; nothing about the message is logged.
 */
export async function POST(req: Request, { params }: { params: Promise<{ sid: string }> }) {
  const { sid } = await params;
  const body = schema.safeParse(await readJson(req));
  if (!body.success) return apiError(400, "VALIDATION", "Invalid share request.");
  try {
    const r = await prepareWhatsAppShare(await getStore(), sid, body.data);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof Error && e.name === "ShareError") {
      const err = e as ShareError;
      return apiError(err.code === "NOT_APPROVED" ? 409 : 400, err.code, err.message);
    }
    if (e instanceof Error && e.name === "TranslationError") {
      const err = e as TranslationError;
      return apiError(err.code === "RATE_LIMITED" ? 429 : 502, `TRANSLATION_${err.code}`, `${err.message} You can share the English summary instead.`);
    }
    return handleStoreError(e, "summaries:whatsapp");
  }
}
