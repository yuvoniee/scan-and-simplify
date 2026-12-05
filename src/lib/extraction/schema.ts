import { z } from "zod";

/**
 * Shape of a report extraction. Shared by the API route (validating model output)
 * and the verification UI. Everything is nullable: missing information stays null.
 */

// Models sometimes return numbers, empty strings or "N/A" for text fields. Normalise to string | null.
const text = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((v): string | null => {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    if (!s || /^(null|n\/?a|none|not available|unknown|-+)$/i.test(s)) return null;
    return s;
  });

export const confidenceSchema = z.enum(["clear", "uncertain"]);
export type Confidence = z.infer<typeof confidenceSchema>;

export const testResultSchema = z.object({
  test_name: text,
  result: text,
  unit: text,
  reference_range: text,
  source_text: text,
  // Anything other than an explicit "clear" is treated as uncertain.
  confidence: z.unknown().transform((v): Confidence => (v === "clear" ? "clear" : "uncertain")),
});
export type TestResult = z.infer<typeof testResultSchema>;

export const extractionSchema = z.object({
  patient: z
    .object({ name: text, age: text, gender: text, phone: text })
    .default({ name: null, age: null, gender: null, phone: null }),
  document: z
    .object({ document_type: text, hospital_or_lab: text, report_date: text, doctor_name: text })
    .default({ document_type: null, hospital_or_lab: null, report_date: null, doctor_name: null }),
  tests: z
    .array(testResultSchema)
    .default([])
    // Drop rows the model emitted with nothing useful in them.
    .transform((rows) => rows.filter((r) => r.test_name || r.result)),
  extraction_notes: z
    .array(z.unknown())
    .default([])
    .transform((notes) => notes.filter((n): n is string => typeof n === "string" && n.trim().length > 0)),
});
export type Extraction = z.infer<typeof extractionSchema>;

/** JSON schema passed to Ollama's `format` option to constrain the model's output. */
export const extractionJsonSchema = {
  type: "object",
  properties: {
    patient: {
      type: "object",
      properties: {
        name: { type: ["string", "null"] },
        age: { type: ["string", "null"] },
        gender: { type: ["string", "null"] },
        phone: { type: ["string", "null"] },
      },
      required: ["name", "age", "gender", "phone"],
    },
    document: {
      type: "object",
      properties: {
        document_type: { type: ["string", "null"] },
        hospital_or_lab: { type: ["string", "null"] },
        report_date: { type: ["string", "null"] },
        doctor_name: { type: ["string", "null"] },
      },
      required: ["document_type", "hospital_or_lab", "report_date", "doctor_name"],
    },
    tests: {
      type: "array",
      items: {
        type: "object",
        properties: {
          test_name: { type: ["string", "null"] },
          result: { type: ["string", "null"] },
          unit: { type: ["string", "null"] },
          reference_range: { type: ["string", "null"] },
          source_text: { type: ["string", "null"] },
          confidence: { type: "string", enum: ["clear", "uncertain"] },
        },
        required: ["test_name", "result", "unit", "reference_range", "source_text", "confidence"],
      },
    },
    extraction_notes: { type: "array", items: { type: "string" } },
  },
  required: ["patient", "document", "tests", "extraction_notes"],
} as const;

/** Parse raw model text into a validated extraction. Never throws. */
export function parseExtraction(raw: string):
  | { ok: true; data: Extraction }
  | { ok: false; reason: "not_json" | "wrong_shape" } {
  let json: unknown;
  try {
    // Tolerate a fenced ```json block even though we request plain JSON.
    const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    json = JSON.parse(cleaned);
  } catch {
    return { ok: false, reason: "not_json" };
  }
  const parsed = extractionSchema.safeParse(json);
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, reason: "wrong_shape" };
}

/** API response contract for POST /api/extract-report. */
export type ExtractErrorCode =
  | "NO_FILE"
  | "UNSUPPORTED_TYPE"
  | "FILE_TOO_LARGE"
  | "PDF_NOT_SUPPORTED"
  | "OLLAMA_UNAVAILABLE"
  | "MODEL_NOT_FOUND"
  | "TIMEOUT"
  | "INVALID_MODEL_RESPONSE"
  | "UNKNOWN";

export type ExtractResponse =
  | { ok: true; extraction: Extraction; model: string; durationMs: number }
  | { ok: false; code: ExtractErrorCode; message: string };
