import path from "node:path";
import { defineConfig } from "prisma/config";
import { dataDir } from "./src/lib/data-dir";

/**
 * Local demonstration database: SQLite file in the local data folder (outside the project,
 * see src/lib/data-dir.ts). Override with DATABASE_URL, e.g. "file:C:/path/to/other.db".
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env.DATABASE_URL ?? "file:" + path.join(dataDir(), "scan-simplify.db").split(path.sep).join("/"),
  },
});
