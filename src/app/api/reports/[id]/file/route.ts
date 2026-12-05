import { getStore } from "@/lib/store";
import { apiError, handleStoreError } from "@/lib/api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Original document, served only to a signed-in nurse from private local storage. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const file = await (await getStore()).readDocument(id);
    if (!file) return apiError(404, "NOT_FOUND", "Original document not available.");
    return new Response(Buffer.from(file.bytes), {
      headers: {
        "Content-Type": file.mime,
        "Content-Disposition": `inline; filename="${encodeURIComponent(file.name)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      },
    });
  } catch (e) {
    return handleStoreError(e, "reports:file");
  }
}
