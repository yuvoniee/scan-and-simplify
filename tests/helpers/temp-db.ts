/**
 * Creates a throwaway Postgres schema with the real Prisma migrations applied.
 * Needs TEST_DATABASE_URL (a separate, empty test database — never the live one),
 * e.g. a second free Supabase project's direct connection (port 5432).
 */
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";
import { createPrismaClient, type Db } from "../../src/lib/db/client";

try {
  process.loadEnvFile(".env.test.local");
} catch {
  // optional file
}

export const TEST_DB_URL = process.env.TEST_DATABASE_URL;

async function migrationSql(): Promise<string> {
  const dir = path.join(process.cwd(), "prisma", "migrations");
  const names = (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const parts = await Promise.all(names.map((m) => readFile(path.join(dir, m, "migration.sql"), "utf8")));
  // Supabase-specific bits (storage bucket) are not part of the app's own schema.
  return parts
    .join("\n")
    .replace(/^INSERT INTO storage\.buckets.*$/gm, "")
    .replace(/^ALTER TABLE "_prisma_migrations".*$/gm, "");
}

export async function withTempDb(fn: (prisma: Db, dir: string, schema: string) => Promise<void>) {
  if (!TEST_DB_URL) throw new Error("Set TEST_DATABASE_URL (in .env.test.local) to a separate test database.");
  const schema = `t_${randomBytes(6).toString("hex")}`;
  const pg = new Client({ connectionString: TEST_DB_URL });
  await pg.connect();
  await pg.query(`CREATE SCHEMA "${schema}"; SET search_path TO "${schema}";`);
  await pg.query(await migrationSql());

  const dir = await mkdtemp(path.join(tmpdir(), "sas-test-"));
  const prevDocs = process.env.DOCUMENTS_DIR;
  process.env.DOCUMENTS_DIR = path.join(dir, "documents");
  const prisma = createPrismaClient(TEST_DB_URL, schema, 3); // Supabase pooler allows few sessions
  try {
    await fn(prisma, dir, schema);
  } finally {
    await prisma.$disconnect();
    process.env.DOCUMENTS_DIR = prevDocs;
    await pg.query(`DROP SCHEMA "${schema}" CASCADE`).catch(() => {});
    await pg.end();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
