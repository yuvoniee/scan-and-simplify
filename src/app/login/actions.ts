"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { dummyHash, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession, readSession } from "@/lib/auth/session";

export type LoginState = { error: string | null };

// Simple in-memory brute-force protection (per email, per server process).
const attempts = new Map<string, { count: number; until: number }>();
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60_000;

function safeNext(next: FormDataEntryValue | null) {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/login") ? n : "/dashboard";
}

export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email.includes("@")) return { error: "Enter a valid email address." };
  if (!password) return { error: "Enter your password." };

  const a = attempts.get(email);
  if (a && a.count >= MAX_ATTEMPTS && a.until > Date.now()) {
    return { error: "Too many failed attempts. Try again in 15 minutes." };
  }

  const prisma = db();
  let user;
  try {
    user = await prisma.nurseUser.findUnique({ where: { email } });
  } catch {
    return { error: "The local database is not available. Run the setup steps in the README." };
  }
  // Always run a hash so response time does not reveal whether the email exists.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash()));

  if (!user || !ok || !user.isActive) {
    attempts.set(email, { count: (a && a.until > Date.now() ? a.count : 0) + 1, until: Date.now() + LOCK_MS });
    await prisma.auditEvent.create({ data: { action: "auth.login_failed", entityType: "nurse", entityId: user?.id ?? "unknown" } }).catch(() => {});
    return { error: user && ok && !user.isActive ? "This account is deactivated." : "Email or password is incorrect." };
  }
  attempts.delete(email);
  await createSession(prisma, user.id);
  await prisma.auditEvent.create({ data: { action: "auth.login", entityType: "nurse", entityId: user.id, actorId: user.id, actorName: user.fullName } });
  redirect(safeNext(form.get("next")));
}

export async function signOut() {
  const prisma = db();
  try {
    const user = await readSession(prisma);
    await destroySession(prisma);
    if (user) await prisma.auditEvent.create({ data: { action: "auth.logout", entityType: "nurse", entityId: user.id, actorId: user.id, actorName: user.fullName } });
  } catch {
    // Even if the database is unavailable, send the user to the login page.
  }
  redirect("/login");
}
