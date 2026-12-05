// Same rule as src/lib/data-dir.ts, for the plain-JS e2e scripts.
import path from "node:path";
const root = process.env.SAS_DATA_DIR
  ? path.resolve(process.env.SAS_DATA_DIR)
  : process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "ScanAndSimplify")
    : path.join(process.env.HOME ?? process.cwd(), ".local", "share", "scan-and-simplify");
export const DATA_DIR = path.join(root, "data");
export const DB_FILE = path.join(DATA_DIR, "scan-simplify.db");
