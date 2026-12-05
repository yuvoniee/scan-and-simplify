import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError, readJson } from "@/lib/api";
import type { PatientInput } from "@/lib/patients/types";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    const store = await getStore();
    const patient = await store.getPatient(id);
    if (!patient) return apiError(404, "NOT_FOUND", "Patient not found.");
    return NextResponse.json({ ok: true, patient, reports: await store.listReports(id) });
  } catch (e) {
    return handleStoreError(e, "patients:get");
  }
}

/** Correct details (e.g. a changed phone number). Patient ID never changes. */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await readJson(req)) as PatientInput | null;
  if (!body || typeof body !== "object") return apiError(400, "VALIDATION", "Invalid request.");
  try {
    return NextResponse.json({ ok: true, patient: await (await getStore()).updatePatient(id, body) });
  } catch (e) {
    return handleStoreError(e, "patients:update");
  }
}

/**
 * Permanently delete a patient with all reports, results, history and original documents.
 * Requires a signed-in nurse (same PHC) and the exact Patient ID repeated in the body.
 */
export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await readJson(req)) as { confirm_patient_id?: unknown } | null;
  if (!/^P-[0-9A-Z]{8}$/.test(id)) return apiError(400, "VALIDATION", "Invalid Patient ID.");
  if (body?.confirm_patient_id !== id) {
    return apiError(400, "CONFIRMATION_REQUIRED", "Type the Patient ID exactly to confirm permanent deletion.");
  }
  try {
    const result = await (await getStore()).deletePatient(id);
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    return handleStoreError(e, "patients:delete");
  }
}
