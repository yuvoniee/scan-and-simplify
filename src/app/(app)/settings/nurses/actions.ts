"use server";

import { randomBytes } from "node:crypto";
import { appUrl } from "@/lib/app-url";
import { revalidatePath } from "next/cache";
import { getNurseState, type Nurse } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type AddNurseState = { error: string | null; notice?: string | null; tempPassword?: string | null };

/** Only an active clinical administrator may manage accounts, and only in their own PHC. */
async function requireAdmin(): Promise<Nurse> {
  const s = await getNurseState();
  if (s.status !== "active" || s.nurse.role !== "clinical_admin") throw new Error("Only a clinical administrator can manage nurse accounts.");
  return s.nurse;
}

async function audit(admin: Nurse, action: string, entityId: string, details?: Record<string, string>) {
  await db().auditEvent.create({ data: { action, entityType: "nurse", entityId, actorId: admin.userId, actorName: admin.fullName, details } });
}

/** A readable random password, e.g. "kx7q-m2vd-9fpa-t4hc" (19 characters). */
function tempPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(16);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

export async function addNurse(_prev: AddNurseState, form: FormData): Promise<AddNurseState> {
  let admin: Nurse;
  try {
    admin = await requireAdmin();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const fullName = String(form.get("fullName") ?? "").trim();
  const role = form.get("role") === "clinical_admin" ? "clinical_admin" : "nurse";
  const method = form.get("method") === "password" ? "password" : "invite";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (fullName.length < 2 || fullName.length > 100) return { error: "Enter the nurse's full name." };
  if (await db().nurseUser.findUnique({ where: { email } })) return { error: "An account with this email already exists." };

  const supabase = supabaseAdmin();
  let userId: string;
  let password: string | null = null;
  if (method === "password") {
    password = tempPassword();
    const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) return { error: `Could not create the account: ${error?.message ?? "unknown error"}` };
    userId = data.user.id;
  } else {
    const origin = await appUrl();
    const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, { redirectTo: `${origin}/auth/callback?next=/set-password` });
    if (error || !data.user) {
      return { error: `The invite email could not be sent (${error?.message ?? "unknown error"}). Set up email (SMTP) in Supabase, or choose "Temporary password".` };
    }
    userId = data.user.id;
  }
  try {
    await db().nurseUser.create({ data: { id: userId, email, fullName, role, phcId: admin.phcId } });
  } catch {
    await supabase.auth.admin.deleteUser(userId).catch(() => {});
    return { error: "Could not save the nurse profile. Nothing was created — try again." };
  }
  await audit(admin, "nurse.create", userId, { role, method });
  revalidatePath("/settings/nurses");
  return method === "password"
    ? { error: null, notice: `${fullName} can now sign in with this temporary password. Give it to them privately; it is shown only once. They can change it with "Forgot password?".`, tempPassword: password }
    : { error: null, notice: `Invite sent to ${email}. They choose their own password from the email link.` };
}

export async function setNurseActive(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const active = form.get("active") === "true";
  if (id === admin.userId && !active) throw new Error("You cannot deactivate your own account.");
  const target = await db().nurseUser.findUnique({ where: { id } });
  if (!target || target.phcId !== admin.phcId) throw new Error("Nurse not found.");
  // Activating a self-registered account is its approval.
  await db().nurseUser.update({ where: { id }, data: active ? { isActive: true, pendingApproval: false } : { isActive: false } });
  if (!active) {
    // Ends any open sessions too (tokens stop refreshing); the profile check already blocks access.
    await supabaseAdmin().auth.admin.signOut(id).catch(() => {});
  }
  await audit(admin, active ? (target.pendingApproval ? "nurse.approve" : "nurse.activate") : "nurse.deactivate", id);
  revalidatePath("/settings/nurses");
}

/** Turn down a self-registration: removes the waiting account completely (it never had access). */
export async function rejectNurse(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = String(form.get("id") ?? "");
  const target = await db().nurseUser.findUnique({ where: { id } });
  if (!target || target.phcId !== admin.phcId || !target.pendingApproval) throw new Error("Request not found.");
  await db().nurseUser.delete({ where: { id } });
  await supabaseAdmin().auth.admin.deleteUser(id).catch(() => {});
  await audit(admin, "nurse.reject", id);
  revalidatePath("/settings/nurses");
}
