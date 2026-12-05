import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { dataDir } from "@/lib/data-dir";

/**
 * LOCAL DEMONSTRATION database: SQLite file (default <data dir>/scan-simplify.db, see data-dir.ts).
 * Server-only. One client per process, reused across Next.js dev hot reloads.
 */
export const DATA_DIR = dataDir();

export function databaseFile(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) return path.resolve(url.slice(5));
  return path.join(DATA_DIR, "scan-simplify.db");
}

export function createPrismaClient(file = databaseFile()) {
  mkdirSync(path.dirname(file), { recursive: true });
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: file }) });
}

const g = globalThis as unknown as { __prisma?: PrismaClient };

export function db(): PrismaClient {
  if (!g.__prisma) g.__prisma = createPrismaClient();
  return g.__prisma;
}

export type Db = PrismaClient;
