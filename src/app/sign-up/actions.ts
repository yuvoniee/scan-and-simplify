"use server";

import { db } from "@/lib/db/client";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { LoginState } from "@/app/login/actions";

/** Most self-registrations allowed to wait at once (limits abuse of the open form). */
const MAX_PENDING = 25;
const DONE: LoginState = {
  error: null,
  notice: "Request sent. Your administrator will check it; you can sign in once it is approved.",
};

/**
 * Self sign-up. Creates a PENDING account: it cannot sign in or see any data until a
 * clinical admin approves it. The same answer is given whether or not the email already
 * has an account, so the form can't be used to discover who is registered.
 */
export async function signUp(_prev: LoginState, form: FormData): Promise<LoginState> {
  if (String(form.get("website") ?? "")) return DONE; // hidden field: only bots fill it
  const fullName = String(form.get("fullName") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (fullName.length < 2 || fullName.length > 100) return { error: "Enter your full name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 12) return { error: "Use a password of at least 12 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };

  try {
    if (await db().nurseUser.findUnique({ where: { email } })) return DONE;
    if ((await db().nurseUser.count({ where: { pendingApproval: true } })) >= MAX_PENDING) {
      return { error: "Too many requests are waiting for approval. Please ask your administrator to add you." };
    }
    const { data, error } = await supabaseAdmin().auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) return DONE; // e.g. already registered with Supabase
    try {
      await db().nurseUser.create({
        data: { id: data.user.id, email, fullName, role: "nurse", phcId: process.env.DEFAULT_PHC_ID || "demo-phc", isActive: false, pendingApproval: true },
      });
    } catch (e) {
      await supabaseAdmin().auth.admin.deleteUser(data.user.id).catch(() => {});
      throw e;
    }
    await db().auditEvent.create({ data: { action: "nurse.signup_request", entityType: "nurse", entityId: data.user.id, actorId: data.user.id, actorName: fullName } }).catch(() => {});
    return DONE;
  } catch {
    return { error: "The service is temporarily unavailable. Please try again." };
  }
}
