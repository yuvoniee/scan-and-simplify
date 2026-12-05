"use client";

/**
 * NO-AI fallback, run in the nurse's browser: text recognition (Tesseract.js) on the photo,
 * then the rule-based parser. The photo never leaves the device for this step; only the
 * recognition engine and its English language data are downloaded (once, then cached).
 */
import type { Extraction } from "./schema";
import { parseReportText } from "./local-parse";

/** Small print reads better when enlarged: OCR often drops decimal points at phone-photo size. */
const TARGET_WIDTH = 2400;

async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(3, Math.max(1, TARGET_WIDTH / bitmap.width));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.filter = "grayscale(1) contrast(1.2)";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export async function readReportWithoutAi(
  file: Blob,
  onProgress?: (fraction: number) => void
): Promise<{ extraction: Extraction; text: string; confidence: number; durationMs: number }> {
  const started = Date.now();
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(await prepare(file));
    return { extraction: parseReportText(data.text), text: data.text, confidence: data.confidence, durationMs: Date.now() - started };
  } finally {
    await worker.terminate();
  }
}
