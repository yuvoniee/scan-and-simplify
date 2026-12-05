import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Supabase Postgres via Prisma. Server-only: the browser never talks to the database.
 * DATABASE_URL is the Supabase pooler connection (transaction mode, port 6543).
 * One client per process, reused across Next.js dev hot reloads.
 */
export function createPrismaClient(url = process.env.DATABASE_URL, schema?: string, maxConnections?: number) {
  if (!url) throw new Error("DATABASE_URL is not set.");
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: url, ...(maxConnections ? { max: maxConnections } : {}) }, schema ? { schema } : undefined),
  });
}

const g = globalThis as unknown as { __prisma?: PrismaClient };

export function db(): PrismaClient {
  if (!g.__prisma) g.__prisma = createPrismaClient();
  return g.__prisma;
}

export type Db = PrismaClient;
