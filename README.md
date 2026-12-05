# Scan & Simplify

A mobile-first web app for PHC nurses: scan lab reports, keep structured patient records, flag results
outside the printed reference range, prioritise review, and prepare plain-language summaries in
English, Kannada and Hindi.

> **LOCAL DEMONSTRATION ARCHITECTURE.** SQLite on one computer, local demo sign-in, local AI.
> Use **synthetic test data only**. Not suitable for real patient records or multi-user clinical deployment.

## Stack
Next.js 15 (App Router) · TypeScript · Tailwind · **SQLite + Prisma 7** (local data folder, see "Where things live") ·
private local document storage · **Ollama** for extraction and summaries (nothing
leaves the computer).

## First-time setup (Windows PowerShell 5.1)

```powershell
npm install
npm run db:migrate
npm run nurse:create -- --email nurse@example.com --name "Demo Nurse"
npm run dev
```

- `npm install` also generates the Prisma client.
- `db:migrate` creates/updates the database in `%LOCALAPPDATA%\ScanAndSimplify\data\`.
- `nurse:create` asks for a password (hidden, min 12 characters). Stored only as a scrypt hash.
  Add `--role clinical_admin` for an administrator; `--reset` to change a password.
- Open http://localhost:3000 and sign in.

Optional, one-off: import the old JSON test data (`store.json` in the data folder) — safe to run twice:

```powershell
npm run data:migrate-legacy
```

## Local AI (Ollama)

```powershell
ollama pull qwen3-vl:4b
```

`.env.local` (server-only):

```
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3-vl:4b
# OLLAMA_SUMMARY_MODEL=   (optional separate model for patient summaries)
```

The installed `qwen3-vl:4b` reads reports well, but for **summaries** it is slow (a "thinking" build:
~3 minutes per summary) and **unreliable in Kannada**. See "Known limitations".

## Patient summaries (demo)

1. Sign in, open **Patient Register** → a patient → **Open report**.
2. In **Patient-friendly summary**, English is selected (Hindi and Kannada are shown as unavailable).
3. Click **Generate summary** → an instant summary built only from the verified results
   (labelled "Template summary (no AI)"), showing patient name, report date, every value, unit,
   printed range and status.
4. Optionally click **Try AI version** → uses the local `qwen3-vl:4b`; if it fails or times out the
   template is used automatically and a notice explains why.
5. Review, optionally **Edit**, tick the confirmation and click **Approve summary**. Nothing is ever
   approved or shared automatically.
6. Click **ಕನ್ನಡ** or **हिन्दी** to see a machine translation of the English summary (MyMemory, called
   from the server). Patient name, lab, test names, values, units, ranges and dates are replaced by
   placeholders before sending, so they are never sent and never changed; if anything comes back altered,
   or the service fails / hits its free limit, the English summary is shown with a **Retry** button.
   Translations are not saved and are marked "Machine-translated. Please have a nurse review before sharing."
   Optional: set `MYMEMORY_EMAIL=` in `.env.local` to raise MyMemory's free daily limit.

## Checks

```powershell
npm test
npm run lint
npx tsc --noEmit
npm run build
npm run summary:test-languages -- en
```

`summary:test-languages` tries the real local AI model on a synthetic report (en, hi or kn) and prints the checks.

## Where things live

| What | Where |
|---|---|
| Local data folder | `%LOCALAPPDATA%\ScanAndSimplify\` — kept **outside the project** so OneDrive never syncs it; override with `SAS_DATA_DIR` |
| Database | `<data folder>/data/scan-simplify.db` (schema: `prisma/schema.prisma`, migrations: `prisma/migrations/`) |
| Original documents | `<data folder>/data/documents/<patient_id>/<report_id>.<ext>` — never in `public/`, served only to signed-in nurses |
| Data access | `src/lib/store/prisma-store.ts` (server-only repository; no Prisma in browser code) |
| Sign-in / sessions | `src/lib/auth/*`, `src/app/login/*` (local demo auth) |
| Clinical rules lifecycle | `src/lib/clinical/rules-repo.ts` (no UI yet; none shipped) |
| Backups made during migration | `<data folder>/backups/` (keep until you are happy with the new setup) |

## Security model (local demo)
- Sessions: random token in an httpOnly cookie, only its SHA-256 stored; 12-hour expiry; logout deletes it.
- Passwords: scrypt (N=65536), never stored or logged in plain text; 5 failed attempts → 15-minute lock.
- Every page and API route requires a valid session; documents are streamed only after the check.
- SQLite has no row-level security: access rules (PHC scoping, verified-only saves, immutable reports
  and approved summaries, two-person clinical rule approval) are enforced in the server repository layer
  and recorded in `AuditEvent`.
- Not production healthcare authentication: no MFA, no password policy beyond length, no account recovery.

## Known limitations
- PDF reports are previewed but not read by the AI; WhatsApp sharing and PDF generation are not implemented.
- Kannada (and to a lesser extent Hindi) summaries from `qwen3-vl:4b` may be poor; the app detects
  repetition loops and flags unknown numbers, medicine/diagnosis wording and missing findings, but a
  native-speaking nurse must review every summary. Consider a stronger multilingual local model via
  `OLLAMA_SUMMARY_MODEL` (not downloaded automatically).
- The fixed Kannada/Hindi interface strings (headings, status labels, the important note) should be
  reviewed by a native speaker.
