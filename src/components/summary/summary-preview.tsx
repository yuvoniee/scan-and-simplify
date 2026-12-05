import { HEADER_LABELS, IMPORTANT_NOTE, NOT_PRINTED, SECTION_TITLE, SEVERITY_TEXT, TABLE_HEADERS } from "@/lib/summary/i18n";
import { SECTION_KEYS, type Language, type SummaryContent, type SummaryFacts } from "@/lib/summary/types";
import { SeverityBadge } from "@/components/clinical/severity";

/**
 * What the patient would see. The results table and the important note are rendered
 * from deterministic data and fixed text — the AI cannot alter numbers, units,
 * ranges or classifications shown here.
 */
export function SummaryPreview({ language, content, facts }: { language: Language; content: SummaryContent; facts: SummaryFacts }) {
  const t = SECTION_TITLE[language];
  const [hTest, hResult, hRange, hStatus] = TABLE_HEADERS[language];
  const scriptClass = language === "en" ? "" : "leading-relaxed";
  return (
    <article lang={language} className={`space-y-5 text-[15px] text-ink ${scriptClass}`}>
      <dl className="grid gap-x-6 gap-y-1 rounded-xl bg-sage-50 px-4 py-3 text-sm sm:grid-cols-3">
        {([
          [HEADER_LABELS[language].patient, facts.patient_name],
          [HEADER_LABELS[language].date, facts.report_date],
          [HEADER_LABELS[language].lab, facts.hospital_or_lab],
        ] as const).map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="font-medium" lang="en">{v ?? NOT_PRINTED[language]}</dd>
          </div>
        ))}
      </dl>
      {SECTION_KEYS.slice(0, 2).map((k) => (
        <section key={k}>
          <h4 className="mb-1 font-semibold text-teal-900">{t[k]}</h4>
          <p className="whitespace-pre-line">{content[k]}</p>
        </section>
      ))}

      <section>
        <h4 className="mb-2 font-semibold text-teal-900">{t.results}</h4>
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-sage-50 text-xs text-muted">
              <tr>{[hTest, hResult, hRange, hStatus].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {facts.results.map((r, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 font-medium">{r.test_name}</td>
                  <td className="px-3 py-2 tabular-nums" lang="en">{r.result ?? "—"} {r.unit ?? ""}</td>
                  <td className="px-3 py-2 tabular-nums" lang="en">{r.reference_range ?? NOT_PRINTED[language]}</td>
                  <td className="px-3 py-2"><SeverityBadge severity={r.severity} label={SEVERITY_TEXT[language][r.severity]} className="whitespace-normal" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {SECTION_KEYS.slice(2).map((k) => (
        <section key={k}>
          <h4 className="mb-1 font-semibold text-teal-900">{t[k]}</h4>
          <p className="whitespace-pre-line">{content[k]}</p>
        </section>
      ))}

      <section className="rounded-xl bg-sage-50 p-4">
        <h4 className="mb-1 font-semibold text-teal-900">{t.note}</h4>
        <p>{IMPORTANT_NOTE[language]}</p>
      </section>
    </article>
  );
}
