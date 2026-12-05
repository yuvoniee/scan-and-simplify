# Scan & Simplify

A mobile-first web app for PHC nurses: scan lab reports, keep structured patient records, flag results
outside the printed reference range, prioritise review, and prepare plain-language summaries in
English, Kannada and Hindi.

> **PILOT.** Hosted on Vercel with Supabase and Google Gemini. Use **synthetic test data only** until the
> clinical and legal review (consent, DPDP Act obligations, data-processing agreements) is complete.

## Stack
Next.js 15 (App Router) · TypeScript · Tailwind · **Supabase** (Postgres via Prisma 7, Auth, Storage) ·
**Google Gemini** for report reading and summaries · deployed on **Vercel** (region `bom1`, Mumbai).

## Setup

### 1. Services
1. **Supabase**: create a project in **South Asia (Mumbai)**.
   - Authentication → Sign In / Providers → Email: turn **off** "Allow new users to sign up" (accounts are invite-only).
   - Authentication → URL Configuration: set Site URL to the app's address and add
     `http://localhost:3000/**` and your Vercel URL(s) to Redirect URLs.
   - Authentication → Emails: in the **Invite user** and **Reset password** templates, make the link
     `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/set-password`
     (use `type=recovery` in the reset template).
2. **Gemini**: create an API key at aistudio.google.com. Turn on billing (paid tier) before any real
   patient data: on the free tier Google may use submitted content to improve its models.
   The free tier allows about **20 requests per model per day**. When the main model runs out, the app
   moves on to the models in `GEMINI_FALLBACK_MODELS` (default `gemini-3.5-flash-lite,gemini-3.6-flash`),
   about 60 requests a day in total, and records which model wrote each summary. The fallback models
   read reports well but write weaker Hindi/Kannada, so the nurse review matters even more.
3. Copy `.env.example` to `.env.local` and fill it in.

### 2. Database and first account (PowerShell)

```powershell
npm install
npm run db:migrate
npm run nurse:create -- --email nurse@example.com --name "Demo Nurse" --role clinical_admin
npm run dev
```

- `db:migrate` creates the tables (row-level security on, no policies) and the private `reports` bucket.
- `nurse:create` emails an invite; the nurse chooses a password. For a test account without email,
  add `--password-file <path>`. `--deactivate` turns an account off.

### 3. Vercel
Import the GitHub repository in Vercel, add every variable from `.env.local` under Project → Settings →
Environment Variables (set `APP_URL` to the deployed address), and deploy. `vercel.json` pins the
functions to Mumbai.

## Patient summaries


1. Sign in, open **Patient Register** → a patient → **Open report**.
2. In **Patient-friendly summary**, English is selected (Hindi and Kannada are shown as unavailable).
3. Click **Generate summary** → an instant summary built only from the verified results
   (labelled "Template summary (no AI)"), showing patient name, report date, every value, unit,
   printed range and status.
4. Optionally click **Try AI version** → uses Gemini; if it fails or times out the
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

`npm test` needs `TEST_DATABASE_URL` in `.env.test.local`: a **separate, empty** Postgres database (for
example a second free Supabase project's direct connection). Each test file works in its own temporary
schema and drops it afterwards. AI tests use a fake Gemini server and need no key.

## Where things live

| What | Where |
|---|---|
| Database | Supabase Postgres (schema: `prisma/schema.prisma`, migrations: `prisma/migrations/`) |
| Original documents | Private Supabase Storage bucket `reports`: `<patient_id>/<report_id>.<ext>` — served only to signed-in nurses through `/api/reports/[id]/file` |
| Data access | `src/lib/store/prisma-store.ts` (server-only repository; no database access from the browser) |
| Sign-in | Supabase Auth: `src/lib/supabase/*`, `src/lib/auth.ts`, `src/app/login/*`, `src/middleware.ts` |
| AI | `src/lib/ai/client.ts` (Gemini) |
| Clinical rules lifecycle | `src/lib/clinical/rules-repo.ts` (no UI yet; none shipped) |

## Security model
- **Sign-in:** Supabase Auth (passwords, rate limiting, reset links). Invite-only; a signed-in user also
  needs an active `NurseUser` profile, which sets their PHC and role.
- **Data:** every table has row-level security enabled with **no policies**, so Supabase's public API
  returns nothing. The app reads and writes only from the server through Prisma, where PHC scoping,
  verified-only saves, immutable reports and approved summaries, and two-person rule approval are
  enforced and recorded in `AuditEvent`.
- **Files:** private bucket, downloaded by the server with the service-role key after the session check.
- **Secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` and `GEMINI_API_KEY` are server-only.
- **What leaves the app:** report images and summary facts go to Google Gemini; translation text
  (with names and values replaced by placeholders) goes to MyMemory.
- **Not yet:** two-factor sign-in, a consent flow, data-retention rules.

## Known limitations
- **Reading without AI.** If Gemini can't be used (quota, outage, no key), the scan screen offers
  **Read without AI**: text recognition (Tesseract.js) runs in the nurse's browser and a rule-based parser
  (`src/lib/extraction/local-parse.ts`) fills the form. Every row is marked uncertain and must be checked,
  and rows whose value doesn't fit the printed range are flagged, because OCR often drops decimal points.
  Works well on clean printed reports, poorly on tilted or blurry photos. The first use downloads the
  reader (a few MB) from the jsDelivr CDN; the photo itself stays on the device.
- PDF reports are previewed but not read by the AI; WhatsApp sharing and PDF generation are not implemented.
- Uploads are limited to 4 MB (Vercel's request limit); photos are shrunk in the browser first.
- Kannada and Hindi output must be reviewed by a native-speaking nurse; the app flags unknown numbers,
  medicine/diagnosis wording, missing findings and repetition loops.
- The fixed Kannada/Hindi interface strings should be reviewed by a native speaker.
