import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

/**
 * Supabase Postgres. Migrations use the DIRECT connection (port 5432);
 * the app uses the pooled DATABASE_URL (see src/lib/db/client.ts).
 * Prisma CLI does not read .env.local, so load it here when it exists
 * (on Vercel the variables come from the project settings instead).
 */
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "" },
});
