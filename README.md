<p align="center">
  <img src="docs/banner.svg" alt="Scan & Simplify — paper lab reports in, clear nurse-verified records out" width="100%">
</p>

<p align="center">
  <a href="https://scan-and-simplify.vercel.app"><b>🌐 Live demo → scan-and-simplify.vercel.app</b></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-15-0B2725?logo=nextdotjs&logoColor=F8F7F2" alt="Next.js 15">
  <img src="https://img.shields.io/badge/React-19-123C3A?logo=react&logoColor=D7A85C" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5.9-123C3A?logo=typescript&logoColor=D7A85C" alt="TypeScript">
  <img src="https://img.shields.io/badge/Supabase-Postgres%20·%20Auth%20·%20Storage-123C3A?logo=supabase&logoColor=D7A85C" alt="Supabase">
  <img src="https://img.shields.io/badge/Gemini-AI-123C3A?logo=googlegemini&logoColor=D7A85C" alt="Gemini">
  <img src="https://img.shields.io/badge/Vercel-Mumbai-0B2725?logo=vercel&logoColor=F8F7F2" alt="Vercel">
</p>

---

## 🩺 The problem

Nurses at Primary Health Centres (PHCs) receive lab reports on paper. Values get copied by hand,
abnormal results are easy to miss, and patients rarely get an explanation in their own language.

**Scan & Simplify** turns a phone photo of a lab report into a structured, searchable patient record —
checked by a nurse before anything is saved — and writes a plain-language summary in
**English, हिन्दी or ಕನ್ನಡ**.

## ✨ Features

| | |
|---|---|
| 📷 **Scan & extract** | Gemini reads the report photo into rows of test, value, unit and range. If AI is unavailable, an on-device OCR reader (Tesseract.js) takes over. |
| ✅ **Nurse-verified** | Nothing is saved or shared until a nurse reviews every row. Uncertain values are flagged. |
| 🚦 **Triage** | Results outside the printed range are highlighted and urgent reports rise to the top. |
| 📈 **Trends** | Sparklines show how a patient's values change across visits. |
| 🗣️ **Patient summaries** | Plain-language summaries in three languages, with read-aloud. |
| 📅 **Follow-up** | Patients due for a recheck, with one-tap call / WhatsApp reminders. |
| 📝 **Referral letters** | Printable referral built from verified results. |
| 👩‍⚕️ **Admin & sign-up** | Nurses request an account; a clinical admin approves it. |
| 🌗 **Dark mode & 3-language UI** | Comfortable at night, usable in the nurse's own language. |

## 📸 Screenshots

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard with clinical review" width="100%">
  <br><sub><b>Dashboard</b>: greeting, scan shortcut and rule-based clinical review</sub>
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/report.png" alt="Verified report"><br><sub><b>Report</b>: every value checked against the printed range</sub></td>
    <td width="50%"><img src="docs/screenshots/patient.png" alt="Patient record"><br><sub><b>Patient record</b>: details and report history</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="30%" align="center"><img src="docs/screenshots/mobile-dashboard.png" alt="Mobile dashboard"><br><sub><b>Mobile</b></sub></td>
    <td width="30%" align="center"><img src="docs/screenshots/mobile-scan.png" alt="Mobile scan screen"><br><sub><b>Scan</b>: photo → AI → nurse check</sub></td>
    <td width="40%" align="center"><img src="docs/screenshots/dashboard-dark.png" alt="Dark mode"><br><sub><b>Dark mode</b></sub></td>
  </tr>
</table>

<sub>All data shown is synthetic.</sub>

## 🧰 Tech stack

| Layer | Technology |
|---|---|
| Frontend | **Next.js 15** (App Router, Server Actions), **React 19**, **TypeScript**, **Tailwind CSS v4** |
| Backend | Next.js route handlers on **Vercel** serverless functions (region `bom1`, Mumbai) |
| Database | **Supabase Postgres** via **Prisma 7** — row-level security on every table |
| Auth & files | **Supabase Auth** (`@supabase/ssr`), private **Supabase Storage** bucket |
| AI | **Google Gemini** (`@google/genai`) with a model fallback chain; **Tesseract.js** OCR fallback |
| Validation & tests | **zod**, Node test runner against throwaway Postgres schemas (98 tests) |
| Email | **Brevo** SMTP for invites and password resets |

## 🏗️ How it works

```
 📱 Photo ──► Gemini / on-device OCR ──► Nurse reviews rows ──► Postgres (scoped to the PHC)
                                                                   │
                         Patient summary (EN / HI / KN) ◄──────────┤
                         Trends · Follow-up · Referral  ◄──────────┘
```

- **Server-only data access** — the browser never talks to the database; every query is limited to the nurse's PHC.
- **Audit trail** — saves, approvals and account changes are recorded.
- **Private files** — report images are streamed only to signed-in nurses after a session check.

## 🚀 Run it locally

```powershell
git clone https://github.com/yuvoniee/scan-and-simplify.git
cd scan-and-simplify
npm install
copy .env.example .env.local   # add Supabase, Gemini and APP_URL values
npm run db:migrate
npm run nurse:create -- --email you@example.com --name "Demo Nurse" --role clinical_admin
npm run dev
```

<details>
<summary><b>Service setup notes</b></summary>

- **Supabase:** create the project in *South Asia (Mumbai)*. Under Authentication → URL Configuration,
  set the Site URL and add `http://localhost:3000/**` and your Vercel URL to Redirect URLs. In the
  *Invite user* and *Reset password* email templates use
  `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/set-password`
  (`type=recovery` for reset).
- **Gemini:** get a key at aistudio.google.com. The free tier allows ~20 requests per model per day;
  `GEMINI_FALLBACK_MODELS` lists models to try next.
- **Vercel:** import the repo, add every variable from `.env.local`, set `APP_URL` to the deployed address.
  Each push to `main` deploys automatically.
- **Tests:** `npm test` needs `TEST_DATABASE_URL` pointing at an empty Postgres database.

</details>

## 📂 Project structure

```
src/
├─ app/            routes: dashboard, scan, patients, follow-up, settings, sign-up, api
├─ components/     UI, clinical review, summary panel, trends
└─ lib/
   ├─ ai/          Gemini client + fallback
   ├─ clinical/    range checks, trends, follow-up
   ├─ extraction/  schema + no-AI parser
   ├─ store/       Prisma repository (PHC-scoped)
   └─ i18n/        English · Hindi · Kannada UI
prisma/            schema and migrations
tests/             integration tests
```

## ⚠️ Disclaimer

This is a **pilot built with synthetic test data only**. It is not a medical device and does not give
diagnoses. Real patient data needs clinical sign-off, consent flows and DPDP Act compliance first.
Hindi and Kannada text should be reviewed by a native-speaking nurse.

---

<p align="center">
  🎓 <b>CSE 3rd-year project</b> · Built with care for the nurses who keep rural healthcare running.
</p>
