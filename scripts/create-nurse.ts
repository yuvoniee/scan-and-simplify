/**
 * Create a nurse account (Supabase Auth user + NurseUser profile).
 *
 *   npm run nurse:create -- --email nurse@example.com --name "Demo Nurse"
 *       → emails an invite; the nurse chooses their own password
 *   options:
 *     --role clinical_admin        (default: nurse)
 *     --phc <id>                   (default: demo-phc)
 *     --password-file <path>       (pilot/test accounts: set the password from a file, no email sent)
 *     --deactivate                 (turn an existing account off; it can no longer sign in)
 *
 * Needs DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and APP_URL in .env.local.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { createPrismaClient } from "../src/lib/db/client";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  const role = arg("role") ?? "nurse";
  const phcId = arg("phc") ?? "demo-phc";
  const deactivate = process.argv.includes("--deactivate");
  if (!email || !email.includes("@") || (!deactivate && !name)) {
    console.error('Usage: npm run nurse:create -- --email nurse@example.com --name "Demo Nurse" [--role clinical_admin] [--phc id] [--password-file path] [--deactivate]');
    process.exitCode = 2;
    return;
  }
  if (!["nurse", "clinical_admin"].includes(role)) throw new Error("Role must be nurse or clinical_admin.");

  const prisma = createPrismaClient();
  try {
    if (deactivate) {
      const u = await prisma.nurseUser.update({ where: { email }, data: { isActive: false } });
      await prisma.auditEvent.create({ data: { action: "nurse.deactivate", entityType: "nurse", entityId: u.id, actorName: "command line" } });
      console.log(`Deactivated ${u.fullName} <${u.email}>.`);
      return;
    }
    if (await prisma.nurseUser.findUnique({ where: { email } })) throw new Error("An account with this email already exists.");

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const file = arg("password-file");
    let userId: string;
    if (file) {
      const password = (await readFile(file, "utf8")).trim();
      if (password.length < 12) throw new Error("Password must be at least 12 characters.");
      const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw new Error(error.message);
      userId = data.user.id;
    } else {
      const appUrl = process.env.APP_URL;
      if (!appUrl) throw new Error("Set APP_URL in .env.local (e.g. http://localhost:3000) so the invite link points at the app.");
      const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, { redirectTo: `${appUrl}/auth/callback?next=/set-password` });
      if (error) throw new Error(error.message);
      userId = data.user.id;
    }
    const user = await prisma.nurseUser.create({ data: { id: userId, email, fullName: name!, role, phcId } });
    await prisma.auditEvent.create({ data: { action: "nurse.create", entityType: "nurse", entityId: user.id, actorName: "command line" } });
    console.log(`Created ${user.fullName} <${user.email}> (role: ${user.role})${file ? "" : " — invite email sent"}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("Error:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
