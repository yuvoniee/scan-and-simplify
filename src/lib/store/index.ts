import "server-only";
import { getNurseState } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { PrismaStore } from "./prisma-store";
import { StoreError, type PatientStore } from "./types";

export { StoreError, isStoreError, STORE_ERROR_STATUS } from "./types";
export type { PatientStore } from "./types";

/**
 * Store for the current request, acting as the signed-in nurse.
 * Throws StoreError if there is no valid session or the database is unavailable.
 */
export async function getStore(): Promise<PatientStore> {
  const state = await getNurseState();
  if (state.status === "unavailable") throw new StoreError("DB_UNAVAILABLE", "The local database could not be opened.");
  if (state.status === "signed_out") throw new StoreError("UNAUTHENTICATED", "Please sign in.");
  if (state.status === "inactive") throw new StoreError("FORBIDDEN", "This account is deactivated.");
  return new PrismaStore(db(), { userId: state.nurse.userId, fullName: state.nurse.fullName, phcId: state.nurse.phcId });
}

/** For API routes that don't need the store (e.g. AI extraction): require a valid session. */
export async function requireApiNurse() {
  const state = await getNurseState();
  if (state.status === "active") return state.nurse;
  throw new StoreError(state.status === "unavailable" ? "DB_UNAVAILABLE" : state.status === "inactive" ? "FORBIDDEN" : "UNAUTHENTICATED", state.status === "signed_out" ? "Please sign in." : "Access denied.");
}
