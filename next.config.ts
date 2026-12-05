import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native SQLite driver must be loaded by Node at runtime, not bundled.
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3", "@prisma/client"],
};

export default nextConfig;
