/** Creates a throwaway SQLite database with the real Prisma migrations applied. */
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { createPrismaClient, type Db } from "../../src/lib/db/client";

export async function withTempDb(fn: (prisma: Db, dir: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(tmpdir(), "sas-sqlite-"));
  const file = path.join(dir, "test.db");
  const migrationsDir = path.join(process.cwd(), "prisma", "migrations");
  const sqlite = new Database(file);
  for (const m of (await readdir(migrationsDir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    sqlite.exec(await readFile(path.join(migrationsDir, m, "migration.sql"), "utf8"));
  }
  sqlite.close();
  const prevDocs = process.env.DOCUMENTS_DIR;
  process.env.DOCUMENTS_DIR = path.join(dir, "documents");
  const prisma = createPrismaClient(file);
  try {
    await fn(prisma, dir);
  } finally {
    await prisma.$disconnect();
    process.env.DOCUMENTS_DIR = prevDocs;
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
