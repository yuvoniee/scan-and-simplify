import path from "node:path";

/**
 * Where local data (SQLite database, original documents, backups) lives.
 * Kept OUTSIDE the project folder by default so that cloud-synced folders
 * (OneDrive, Dropbox…) never upload patient data.
 *   SAS_DATA_DIR overrides; otherwise %LOCALAPPDATA%\ScanAndSimplify (Windows),
 *   else ~/.local/share/scan-and-simplify.
 * No "server-only" import: also used by CLI scripts.
 */
export function dataRoot(): string {
  if (process.env.SAS_DATA_DIR) return path.resolve(process.env.SAS_DATA_DIR);
  if (process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, "ScanAndSimplify");
  return path.join(process.env.HOME ?? process.cwd(), ".local", "share", "scan-and-simplify");
}

export const dataDir = () => path.join(dataRoot(), "data");
export const backupsDir = () => path.join(dataRoot(), "backups");
