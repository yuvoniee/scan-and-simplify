import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore } from "@/lib/store";
import { apiError, handleStoreError, readJson } from "@/lib/api";

export const dynamic = "force-dynamic";

const schema = z.object({
  /** Free text: name, phone or Patient ID. */
  query: z.string().max(120).optional(),
  /** Structured probe for match suggestions (e.g. from a report). */
  probe: z
    .object({
      name: z.string().max(120).nullish(),
      age: z.number().int().min(0).max(120).nullish(),
      gender: z.string().max(20).nullish(),
      phone: z.string().max(30).nullish(),
    })
    .optional(),
  exclude_id: z.string().optional(),
});

export async function POST(req: Request) {
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, "VALIDATION", "Invalid search.");
  const { query, probe, exclude_id } = parsed.data;
  try {
    const store = await getStore();
    const [results, suggestions] = await Promise.all([
      query !== undefined ? store.listPatients(query) : Promise.resolve(undefined),
      probe ? store.suggestMatches(probe, exclude_id) : Promise.resolve(undefined),
    ]);
    return NextResponse.json({ ok: true, results, suggestions });
  } catch (e) {
    return handleStoreError(e, "patients:search");
  }
}
