import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { supabaseServer } from "@/lib/supabase/server";

/** Sign-in by Supabase Auth; the nurse profile (PHC, role, active) lives in NurseUser, keyed by the auth user id. */

export const PHC_NAME = process.env.PHC_NAME || "Demo PHC (synthetic data)";

export interface Nurse {
  userId: string;
  email: string | null;
  fullName: string;
  phcId: string;
  phcName: string;
  role: "nurse" | "clinical_admin";
}

export type NurseState =
  | { status: "signed_out" }
  | { status: "unavailable" }
  | { status: "inactive"; email: string | null; pending?: boolean }
  | { status: "active"; nurse: Nurse };

/** Current nurse for this request (memoised per request). */
export const getNurseState = cache(async (): Promise<NurseState> => {
  let user;
  try {
    const { data } = await (await supabaseServer()).auth.getUser();
    if (!data.user) return { status: "signed_out" };
    user = await db().nurseUser.findUnique({ where: { id: data.user.id } });
    // Signed in to Supabase but no nurse profile: treat as not allowed.
    if (!user) return { status: "inactive", email: data.user.email ?? null };
  } catch (e) {
    console.error("[auth] database unavailable", e instanceof Error ? e.message.split("\n")[0] : "");
    return { status: "unavailable" };
  }
  if (!user) return { status: "signed_out" };
  if (!user.isActive) return { status: "inactive", email: user.email, pending: user.pendingApproval };
  return {
    status: "active",
    nurse: {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      phcId: user.phcId,
      phcName: PHC_NAME,
      role: user.role === "clinical_admin" ? "clinical_admin" : "nurse",
    },
  };
});

/** For pages: returns the active nurse or redirects to /login with a reason. */
export async function requireNurse(): Promise<Nurse> {
  const s = await getNurseState();
  if (s.status === "active") return s.nurse;
  redirect(s.status === "signed_out" ? "/login" : `/login?reason=${s.status}`);
}
