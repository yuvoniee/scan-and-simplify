import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { PageHeader } from "@/components/ui/page-header";
import { isRuleInForce } from "@/lib/clinical/engine";
import { getStore } from "@/lib/store";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Clinical rules" };

const fmt = (v: number | null) => (v === null ? "—" : String(v));

export default async function ClinicalRulesPage() {
  const rules = await (await getStore()).listAllRules();
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Clinical threshold rules"
        description="Read-only. Rules are created by one clinical administrator and approved by another in the database; every change is audited."
      />
      <Card>
        {rules.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="No clinical thresholds configured"
            description="Critical and Urgent classification is inactive. Results are compared only with the reference range printed on each report."
          />
        ) : (
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-sage-50 text-xs uppercase tracking-wider text-muted">
                <tr>{["Rule", "Applies to", "Units", "Group", "Critical ≤ / ≥", "Urgent ≤ / ≥", "Status", "Source"].map((h) => <th key={h} className="px-3 py-2.5">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rules.map((r) => (
                  <tr key={`${r.rule_id}@${r.version}`}>
                    <td className="px-3 py-2.5 font-mono">{r.rule_id} v{r.version}</td>
                    <td className="px-3 py-2.5">{r.test_names.join(", ")}</td>
                    <td className="px-3 py-2.5">{r.units.join(", ")}</td>
                    <td className="px-3 py-2.5">
                      {r.age_min_years !== null || r.age_max_years !== null ? `${r.age_min_years ?? 0}–${r.age_max_years ?? "∞"} y` : "All ages"}
                      {r.sex ? ` · ${r.sex}` : ""}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{fmt(r.critical_low)} / {fmt(r.critical_high)}</td>
                    <td className="px-3 py-2.5 tabular-nums">{fmt(r.urgent_low)} / {fmt(r.urgent_high)}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={isRuleInForce(r, today) ? "success" : r.status === "draft" ? "amber" : "neutral"}>
                        {isRuleInForce(r, today) ? "In force" : r.status === "approved" ? "Approved · not in force" : r.status}
                      </Badge>
                      {r.approved_by_name && r.approved_at && (
                        <span className="mt-1 block text-xs text-muted">Approved by {r.approved_by_name}, {formatDate(r.approved_at)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-muted">{r.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        )}
      </Card>
    </>
  );
}
