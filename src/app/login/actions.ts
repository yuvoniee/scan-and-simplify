"use server";

import { redirect } from "next/navigation";
import { appUrl } from "@/lib/app-url";
import { db } from "@/lib/db/client";
import { supabaseServer } from "@/lib/supabase/server";

export type LoginState = { error: string | null; notice?: string | null };

function safeNext(next: FormDataEntryValue | null) {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/login") ? n : "/dashboard";
}

async function audit(action: string, entityId: string, actor?: { id: string; fullName: string }) {
  await db()
    .auditEvent.create({ data: { action, entityType: "nurse", entityId, actorId: actor?.id, actorName: actor?.fullName } })
    .catch(() => {});
}

/** Email + password sign-in. Supabase Auth checks the password and rate-limits attempts. */
export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email.includes("@")) return { error: "Enter a valid email address." };
  if (!password) return { error: "Enter your password." };

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    await audit("auth.login_failed", "unknown");
    if (error?.status === 429) return { error: "Too many attempts. Wait a few minutes and try again." };
    return { error: "Email or password is incorrect." };
  }

  let nurse;
  try {
    nurse = await db().nurseUser.findUnique({ where: { id: data.user.id } });
  } catch {
    await supabase.auth.signOut();
    return { error: "The service is temporarily unavailable. Please try again." };
  }
  if (!nurse || !nurse.isActive) {
    await supabase.auth.signOut();
    await audit("auth.login_failed", data.user.id);
    if (nurse?.pendingApproval) return { error: "Your account is waiting for your administrator's approval." };
    return { error: "This account is not active. Ask your administrator." };
  }
  await audit("auth.login", nurse.id, nurse);
  redirect(safeNext(form.get("next")));
}

export async function signOut() {
  try {
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.getUser();
    await supabase.auth.signOut();
    if (data.user) await audit("auth.logout", data.user.id, { id: data.user.id, fullName: data.user.email ?? "" });
  } catch {
    // Even if a service is unavailable, send the user to the login page.
  }
  redirect("/login");
}

/** Sends a password-reset link. Always answers the same way, so it doesn't reveal which emails exist. */
export async function requestPasswordReset(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email.includes("@")) return { error: "Enter a valid email address." };
  try {
    const origin = await appUrl();
    await (await supabaseServer()).auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/callback?next=/set-password` });
  } catch (e) {
    console.error("[auth] reset email failed", e instanceof Error ? e.message : "");
  }
  return { error: null, notice: "If that email has an account, a reset link is on its way. Check your inbox." };
}

/** Sets a new password for the signed-in user (after an invite or reset link). */
export async function setPassword(_prev: LoginState, form: FormData): Promise<LoginState> {
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password.length < 12) return { error: "Use at least 12 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "This link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  await audit("auth.password_set", data.user.id);
  redirect("/dashboard");
}
