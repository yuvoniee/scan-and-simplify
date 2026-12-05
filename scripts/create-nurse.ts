/**
 * Create (or reset the password of) a LOCAL DEMO nurse account.
 *
 *   npm run nurse:create -- --email nurse@example.com --name "Demo Nurse"
 *       → prompts for the password (hidden; minimum 12 characters)
 *   options:
 *     --role clinical_admin        (default: nurse)
 *     --reset                      (change the password of an existing account)
 *     --password-file <path>       (read the password from a file instead of prompting)
 *
 * The password is stored only as a scrypt hash and is never printed.
 */
import { readFile } from "node:fs/promises";
import { createPrismaClient } from "../src/lib/db/client";
import { hashPassword, MIN_PASSWORD_LENGTH } from "../src/lib/auth/password";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error("No interactive terminal. Use --password-file <path>."));
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(value);
        }
        if (c === "\u0003") process.exit(130); // Ctrl+C
        if (c === "\u0008" || c === "\u007f") value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  const role = arg("role") ?? "nurse";
  const reset = process.argv.includes("--reset");
  if (!email || !email.includes("@") || (!reset && !name)) {
    console.error('Usage: npm run nurse:create -- --email nurse@example.com --name "Demo Nurse" [--role clinical_admin] [--reset] [--password-file path]');
    process.exitCode = 2;
    return;
  }
  if (!["nurse", "clinical_admin"].includes(role)) throw new Error("Role must be nurse or clinical_admin.");

  const file = arg("password-file");
  let password: string;
  if (file) password = (await readFile(file, "utf8")).trim();
  else {
    password = await promptHidden(`Password for ${email} (min ${MIN_PASSWORD_LENGTH} chars): `);
    const again = await promptHidden("Repeat password: ");
    if (again !== password) throw new Error("Passwords do not match.");
  }
  const passwordHash = await hashPassword(password);

  const prisma = createPrismaClient();
  try {
    const existing = await prisma.nurseUser.findUnique({ where: { email } });
    if (existing && !reset) throw new Error("An account with this email already exists (use --reset to change its password).");
    if (!existing && reset) throw new Error("No account with this email.");
    const user = existing
      ? await prisma.nurseUser.update({ where: { email }, data: { passwordHash } })
      : await prisma.nurseUser.create({ data: { email, fullName: name!, role, passwordHash } });
    if (existing) await prisma.session.deleteMany({ where: { userId: user.id } }); // sign out everywhere
    await prisma.auditEvent.create({ data: { action: existing ? "nurse.password_reset" : "nurse.create", entityType: "nurse", entityId: user.id, actorName: "command line" } });
    console.log(`${existing ? "Password reset for" : "Created"} ${user.fullName} <${user.email}> (role: ${user.role}).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("Error:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
