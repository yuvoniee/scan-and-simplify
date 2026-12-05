import { NextResponse } from "next/server";
import { aiChatDetailed, aiStatus, AiError, getAiConfig } from "@/lib/ai/client";
import { EXTRACTION_PROMPT } from "@/lib/extraction/prompt";
import { extractionJsonSchema, parseExtraction, type ExtractErrorCode, type ExtractResponse } from "@/lib/extraction/schema";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/lib/extraction/constants";
import { requireApiNurse } from "@/lib/store";
import { handleStoreError } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function fail(status: number, code: ExtractErrorCode, message: string) {
  // Log only the error code — never document contents or extracted values.
  console.warn(`[extract-report] ${code}`);
  return NextResponse.json<ExtractResponse>({ ok: false, code, message }, { status });
}

/** Identify the real file type from its first bytes rather than trusting the browser. */
function sniff(bytes: Uint8Array): "image/jpeg" | "image/png" | "application/pdf" | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "application/pdf";
  return null;
}

/** GET: health check for the local model (used by the scan page and for manual testing). */
export async function GET() {
  try {
    await requireApiNurse();
  } catch (e) {
    return handleStoreError(e, "extract:health");
  }
  return NextResponse.json(await aiStatus());
}

export async function POST(req: Request) {
  try {
    await requireApiNurse();
  } catch (e) {
    return handleStoreError(e, "extract");
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "NO_FILE", "No file was received. Please choose a report to upload.");
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return fail(400, "NO_FILE", "No file was received. Please choose a report to upload.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return fail(413, "FILE_TOO_LARGE", `This file is larger than ${MAX_UPLOAD_MB} MB. Please upload a smaller photo.`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);

  if (kind === "application/pdf") {
    return fail(
      415,
      "PDF_NOT_SUPPORTED",
      "PDF reading isn't available yet. Please upload a clear photo (JPG or PNG) of each page instead."
    );
  }
  if (!kind) {
    return fail(415, "UNSUPPORTED_TYPE", "Only JPG and PNG images can be read. Please upload a photo of the report.");
  }

  const started = Date.now();
  let raw: string;
  let usedModel = getAiConfig().model;
  try {
    ({ text: raw, model: usedModel } = await aiChatDetailed({
      prompt: EXTRACTION_PROMPT,
      images: [{ data: Buffer.from(bytes).toString("base64"), mimeType: kind }],
      jsonSchema: extractionJsonSchema,
      signal: req.signal,
    }));
  } catch (err) {
    if (err instanceof AiError) {
      switch (err.kind) {
        case "unavailable":
          return fail(503, "AI_UNAVAILABLE", "The AI service is not reachable right now. Please try again in a moment.");
        case "model_not_found":
          return fail(503, "MODEL_NOT_FOUND", `The AI model "${getAiConfig().model}" is not available. Ask your administrator to check GEMINI_MODEL.`);
        case "timeout":
          return fail(504, "TIMEOUT", "The AI took too long to read this report. Try again, or use a smaller, clearer photo.");
        case "bad_response":
          return fail(502, "INVALID_MODEL_RESPONSE", "The AI returned an unexpected response. Please try again.");
      }
    }
    if (req.signal.aborted) return fail(499, "UNKNOWN", "Request cancelled.");
    return fail(500, "UNKNOWN", "Something went wrong while reading the report. Please try again.");
  }

  const parsed = parseExtraction(raw);
  if (!parsed.ok) {
    return fail(
      502,
      "INVALID_MODEL_RESPONSE",
      "The AI could not produce a readable result for this image. Try again or retake the photo."
    );
  }

  return NextResponse.json<ExtractResponse>({
    ok: true,
    extraction: parsed.data,
    model: usedModel,
    durationMs: Date.now() - started,
  });
}
