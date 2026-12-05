/**
 * Import the legacy synthetic JSON store into SQLite.
 *   npm run data:migrate-legacy
 * Safe to run more than once. Never modifies .data/store.json or .data/files/.
 */
import path from "node:path";
import { createPrismaClient } from "../src/lib/db/client";
import { backupsDir, dataDir } from "../src/lib/data-dir";
import { legacyStoreExists, migrateLegacyJson } from "../src/lib/migration/legacy-json";

async function main() {
  const root = process.cwd();
  const legacyDir = dataDir();
  if (!(await legacyStoreExists(legacyDir))) {
    console.log(`No legacy store found at ${path.join(legacyDir, "store.json")} — nothing to migrate.`);
    return;
  }
  const prisma = createPrismaClient();
  try {
    const s = await migrateLegacyJson(prisma, { legacyDir, backupRoot: backupsDir() });
    console.log(`Backup: ${s.backupDir ? path.relative(root, s.backupDir) : "(none)"}`);
    console.log(`Found in JSON: ${s.found.patients} patients, ${s.found.reports} reports, ${s.found.testResults} test results, ${s.found.documents} documents`);
    for (const x of [...s.patients, ...s.reports]) {
      const doc = "document" in x && x.document ? ` (document: ${x.document})` : "";
      console.log(`  ${x.id.padEnd(11)} ${x.outcome}${doc}${x.note ? ` — ${x.note}` : ""}`);
    }
    const v = s.verification;
    console.log(`Verified in SQLite: ${v.patientsInDb} patients, ${v.reportsInDb} reports, ${v.testResultsInDb} test results, ${v.documentsOk} documents (checksums OK), relationships ${v.relationshipsOk ? "OK" : "MISMATCH"}`);
    console.log(s.ok ? "RESULT: migration verified." : "RESULT: migration INCOMPLETE — see above.");
    process.exitCode = s.ok ? 0 : 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("Migration failed:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
