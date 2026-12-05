import { test } from "node:test";
import assert from "node:assert/strict";
import { generateId, mapDbError, sortReports } from "../src/lib/store/mappers";
import { documentPath, readDocument, sniffMime } from "../src/lib/files/storage";

test("IDs keep the original format", () => {
  for (let i = 0; i < 200; i++) {
    assert.match(generateId("P"), /^P-[0-9A-HJKMNP-TV-Z]{8}$/);
    assert.match(generateId("R"), /^R-[0-9A-HJKMNP-TV-Z]{8}$/);
  }
});

test("document paths: built only from validated IDs; traversal rejected", async () => {
  assert.equal(documentPath("P-KFPZ48XV", "R-Y7SA6ZKB", "image/png"), "P-KFPZ48XV/R-Y7SA6ZKB.png");
  assert.throws(() => documentPath("../etc", "R-Y7SA6ZKB", "image/png"));
  assert.throws(() => documentPath("P-KFPZ48XV", "R-Y7SA6ZKB", "text/html"));
  for (const bad of ["../store.json", "P-KFPZ48XV/../../x.png", "P-KFPZ48XV\\R-Y7SA6ZKB.png", "/etc/passwd", "P-KFPZ48XV/R-Y7SA6ZKB.exe"]) {
    await assert.rejects(() => readDocument(bad), bad);
  }
});

test("file type comes from the bytes, not the browser", () => {
  assert.equal(sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1])), "image/png");
  assert.equal(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0])), "image/jpeg");
  assert.equal(sniffMime(new TextEncoder().encode("%PDF-1.4")), "application/pdf");
  assert.equal(sniffMime(new TextEncoder().encode("<html>")), null);
});

test("database errors become nurse-safe codes", () => {
  assert.equal(mapDbError({ code: "P2021", message: "table does not exist" }).code, "NOT_CONFIGURED");
  assert.equal(mapDbError({ message: 'relation "Patient" does not exist' }).code, "NOT_CONFIGURED");
  assert.equal(mapDbError({ message: "connect ECONNREFUSED 127.0.0.1:5432" }).code, "DB_UNAVAILABLE");
  assert.equal(mapDbError({ code: "P2002", meta: { target: ["documentSha256"] } }).code, "DUPLICATE_REPORT");
  assert.equal(mapDbError({ code: "P2025" }).code, "NOT_FOUND");
});

test("reports sort by report date, else upload date", () => {
  const s = sortReports([{ report_date: null, uploaded_at: "2026-11-01" }, { report_date: "2026-11-20", uploaded_at: "2026-10-01" }]);
  assert.equal(s[0].report_date, "2026-11-20");
});
