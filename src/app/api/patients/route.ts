import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError, readJson } from "@/lib/api";
import type { PatientInput } from "@/lib/patients/types";

export const dynamic = "force-dynamic";

/** List all patients (no query string — search uses POST /api/patients/search to keep PII out of URLs). */
export async function GET() {
  try {
    return NextResponse.json({ ok: true, patients: await (await getStore()).listPatients() });
  } catch (e) {
    return handleStoreError(e, "patients:list");
  }
}

/** Register a patient. Patient ID is generated here, on the server. */
export async function POST(req: Request) {
  const body = (await readJson(req)) as (PatientInput & { acknowledge_matches?: boolean }) | null;
  if (!body || typeof body !== "object") return apiError(400, "VALIDATION", "Invalid request.");
  const { acknowledge_matches, ...input } = body;
  try {
    const patient = await (await getStore()).createPatient(input, { acknowledgeMatches: acknowledge_matches === true });
    return NextResponse.json({ ok: true, patient }, { status: 201 });
  } catch (e) {
    return handleStoreError(e, "patients:create");
  }
}
