import "server-only";
import { NextResponse } from "next/server";
import { isStoreError, STORE_ERROR_STATUS } from "@/lib/store";

export type ApiError = { ok: false; code: string; message: string; details?: unknown };

export function apiError(status: number, code: string, message: string, details?: unknown) {
  return NextResponse.json<ApiError>({ ok: false, code, message, details }, { status });
}

/** Map store errors to HTTP. Logs only the error code, never patient data. */
export function handleStoreError(e: unknown, where: string) {
  if (isStoreError(e)) {
    if (STORE_ERROR_STATUS[e.code] >= 500) console.warn(`[${where}] ${e.code}`);
    return apiError(STORE_ERROR_STATUS[e.code], e.code, e.message, e.details);
  }
  console.error(`[${where}] unexpected error`, e instanceof Error ? e.name : "unknown");
  return apiError(500, "UNKNOWN", "Something went wrong. Nothing was saved. Please try again.");
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}
