import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError } from "@/lib/api";
import { linkReportSchema } from "@/lib/patients/types";
import { MAX_UPLOAD_BYTES } from "@/lib/extraction/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED = new Set(["image/jpeg", "image/png", "application/pdf"]);

/**
 * Link a NURSE-CONFIRMED report to a patient.
 * multipart/form-data: `payload` (JSON, see linkReportSchema) + optional `file` (original document).
 * Rejected unless both the extraction and the patient identity were explicitly confirmed
 * and no test is still marked uncertain.
 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError(400, "VALIDATION", "Invalid request.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(String(form.get("payload") ?? ""));
  } catch {
    return apiError(400, "VALIDATION", "Invalid request.");
  }

  const parsed = linkReportSchema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const unverified = parsed.error.issues.some((i) =>
      ["extraction_confirmed", "patient_confirmed", "tests"].includes(String(i.path.at(-1) ?? i.path[0]))
    );
    return apiError(unverified ? 422 : 400, unverified ? "NOT_VERIFIED" : "VALIDATION", first?.message ?? "Invalid report.");
  }

  const file = form.get("file");
  let upload = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_UPLOAD_BYTES) return apiError(413, "FILE_TOO_LARGE", "The original document is too large.");
    if (!ALLOWED.has(file.type)) return apiError(415, "UNSUPPORTED_TYPE", "Unsupported document type.");
    upload = { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name, mime: file.type };
  }

  try {
    const { report, alreadySaved } = await (await getStore()).linkReport(parsed.data, upload);
    return NextResponse.json({ ok: true, report_id: report.report_id, patient_id: report.patient_id, already_saved: alreadySaved }, { status: alreadySaved ? 200 : 201 });
  } catch (e) {
    return handleStoreError(e, "reports:link");
  }
}
