"use client";

import { useId, useMemo, useState } from "react";
import { AlertTriangle, Check, Plus, ShieldCheck, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { checkReferenceRange } from "@/lib/reference-range";
import type { Extraction, TestResult } from "@/lib/extraction/schema";
import { cn } from "@/lib/utils";
import { RangeIndicator } from "./range-indicator";

type Row = TestResult & { key: string };

const PATIENT_FIELDS = [
  ["name", "Name"],
  ["age", "Age"],
  ["gender", "Gender"],
  ["phone", "Phone"],
] as const;

const DOCUMENT_FIELDS = [
  ["document_type", "Report type"],
  ["hospital_or_lab", "Hospital / lab"],
  ["report_date", "Report date"],
  ["doctor_name", "Doctor"],
] as const;

function FieldInput({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  className?: string;
}) {
  const id = useId();
  const missing = !value;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 flex items-center gap-2 text-xs font-medium text-muted">
        {label}
        {missing && <span className="text-[11px] font-normal text-muted/80">· not found on report</span>}
      </label>
      <input
        id={id}
        value={value ?? ""}
        placeholder="—"
        onChange={(e) => onChange(e.target.value.trim() ? e.target.value : null)}
        className={cn(
          "h-11 w-full rounded-lg border bg-white px-3 text-[15px] text-ink focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-100",
          missing ? "border-dashed border-line bg-sage-50" : "border-line"
        )}
      />
    </div>
  );
}

let rowCounter = 0;
const newKey = () => `row-${++rowCounter}`;

export function VerificationForm({
  initial,
  onConfirm,
  onDiscard,
}: {
  initial: Extraction;
  onConfirm: (data: Extraction) => void;
  onDiscard: () => void;
}) {
  const [patient, setPatient] = useState(initial.patient);
  const [document, setDocument] = useState(initial.document);
  const [rows, setRows] = useState<Row[]>(() => initial.tests.map((t) => ({ ...t, key: newKey() })));
  const [attested, setAttested] = useState(false);

  const uncertainCount = rows.filter((r) => r.confidence === "uncertain").length;
  const outsideCount = useMemo(
    () => rows.filter((r) => r.confidence === "clear" && checkReferenceRange(r).status === "outside").length,
    [rows]
  );
  const canConfirm = attested && uncertainCount === 0;

  function updateRow(key: string, patch: Partial<TestResult>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function cell(row: Row, field: "test_name" | "result" | "unit" | "reference_range", label: string, cls?: string) {
    return (
      <input
        aria-label={`${label} for ${row.test_name ?? "test"}`}
        value={row[field] ?? ""}
        placeholder="—"
        onChange={(e) => updateRow(row.key, { [field]: e.target.value.trim() ? e.target.value : null })}
        className={cn(
          "h-10 w-full min-w-0 rounded-lg border border-transparent bg-transparent px-2 text-[15px] text-ink hover:border-line focus:border-teal-700 focus:bg-white focus:outline-none focus:ring-4 focus:ring-teal-100",
          !row[field] && "border-dashed border-line",
          cls
        )}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-sm text-amber-700">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <p>
          <strong className="font-semibold">Unverified AI extraction.</strong> Compare every value with the original report and
          correct any mistakes. Nothing is saved as a medical record until you confirm.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Patient details</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            {PATIENT_FIELDS.map(([k, label]) => (
              <FieldInput key={k} label={label} value={patient[k]} onChange={(v) => setPatient((p) => ({ ...p, [k]: v }))} className={k === "name" ? "col-span-2" : undefined} />
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Document details</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            {DOCUMENT_FIELDS.map(([k, label]) => (
              <FieldInput key={k} label={label} value={document[k]} onChange={(v) => setDocument((d) => ({ ...d, [k]: v }))} className={k === "hospital_or_lab" || k === "document_type" ? "col-span-2" : undefined} />
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-wrap">
          <div>
            <CardTitle>Test results</CardTitle>
            <CardDescription>Ranges are compared only with the range printed on this report.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {uncertainCount > 0 && <Badge tone="amber">{uncertainCount} uncertain</Badge>}
            {outsideCount > 0 && <Badge tone="amber">{outsideCount} outside printed range</Badge>}
          </div>
        </CardHeader>
        <CardContent className="px-3 sm:px-4">
          {rows.length === 0 ? (
            <p className="rounded-xl bg-sage-50 px-4 py-6 text-center text-sm text-muted">
              No test results were found on this image. Add them manually or retake a clearer photo.
            </p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line">
              <div className="hidden grid-cols-[1.6fr_0.9fr_0.8fr_1.2fr_auto] gap-2 border-b border-line bg-sage-50 px-3 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted lg:grid">
                <span>Test</span><span>Result</span><span>Unit</span><span>Printed range</span><span className="w-[220px]">Status</span>
              </div>
              <ul className="divide-y divide-line">
                {rows.map((row) => {
                  const uncertain = row.confidence === "uncertain";
                  return (
                    <li key={row.key} className={cn("px-3 py-3", uncertain && "bg-[#FAF8F1]")}>
                      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[1.6fr_0.9fr_0.8fr_1.2fr_auto] lg:items-center">
                        <div className="col-span-2 lg:col-span-1">{cell(row, "test_name", "Test name", "font-medium text-teal-900")}</div>
                        <div><span className="px-2 text-[11px] text-muted lg:hidden">Result</span>{cell(row, "result", "Result", "tabular-nums")}</div>
                        <div><span className="px-2 text-[11px] text-muted lg:hidden">Unit</span>{cell(row, "unit", "Unit")}</div>
                        <div className="col-span-2 lg:col-span-1"><span className="px-2 text-[11px] text-muted lg:hidden">Printed range</span>{cell(row, "reference_range", "Printed reference range", "tabular-nums")}</div>
                        <div className="col-span-2 flex flex-wrap items-center gap-2 lg:col-span-1 lg:w-[220px] lg:justify-end">
                          <RangeIndicator check={checkReferenceRange(row)} uncertain={uncertain} />
                          {uncertain ? (
                            <Button variant="secondary" size="sm" onClick={() => updateRow(row.key, { confidence: "clear" })}>
                              <Check /> Checked
                            </Button>
                          ) : (
                            <Button variant="ghost" size="sm" aria-label="Mark as uncertain again" title="Mark as uncertain again" onClick={() => updateRow(row.key, { confidence: "uncertain" })}>
                              <Undo2 />
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" aria-label={`Remove ${row.test_name ?? "row"}`} onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}>
                            <Trash2 />
                          </Button>
                        </div>
                      </div>
                      {row.source_text && (
                        <p className="mt-1.5 px-2 font-mono text-xs text-muted">
                          <span className="font-sans">Read as:</span> “{row.source_text}”
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() =>
              setRows((rs) => [...rs, { key: newKey(), test_name: null, result: null, unit: null, reference_range: null, source_text: null, confidence: "clear" }])
            }
          >
            <Plus /> Add test row
          </Button>
        </CardContent>
      </Card>

      {initial.extraction_notes.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Notes from the reader</CardTitle></CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
              {initial.extraction_notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card className="border-teal-900/20">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={attested}
              onChange={(e) => setAttested(e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-teal-900"
            />
            <span className="text-[15px] text-ink">
              I have compared every value above with the original report and corrected any mistakes.
            </span>
          </label>
          {uncertainCount > 0 && (
            <p className="text-sm text-amber-700">
              {uncertainCount} {uncertainCount === 1 ? "row is" : "rows are"} still marked uncertain. Check or remove {uncertainCount === 1 ? "it" : "them"} before confirming.
            </p>
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="ghost" size="lg" onClick={onDiscard}>Discard</Button>
            <Button
              size="lg"
              disabled={!canConfirm}
              onClick={() => onConfirm({ patient, document, tests: rows.map(({ key: _k, ...t }) => t), extraction_notes: initial.extraction_notes })}
            >
              <ShieldCheck /> Confirm results
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

