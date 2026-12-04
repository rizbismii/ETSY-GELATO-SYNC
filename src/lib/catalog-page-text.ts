import path from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";

const OCR_CACHE = path.join(tmpdir(), "pressroom-tesseract");

/**
 * Read words from a catalog-page screenshot. A plain product photo often has no words.
 * This does not call Printify or Pollinations, and it does not log secrets.
 */
export async function readCatalogImageText(bytes: Uint8Array): Promise<string> {
  const handle: { stop: (() => Promise<void>) | null } = { stop: null };
  let stopped = false;
  const read = async () => {
    try {
      const prepared = await prepareForReading(bytes);
      const { createWorker } = await import("tesseract.js");
      const created = await createWorker("eng", 1, { logger: () => {}, cachePath: OCR_CACHE });
      handle.stop = () => created.terminate().then(() => undefined);
      if (stopped) return "";
      const recognized = await created.recognize(Buffer.from(prepared));
      return (recognized.data.text || "")
        .split(/\n+/)
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .join("\n")
        .slice(0, 800);
    } catch {
      return "";
    }
  };
  try {
    return await Promise.race([
      read(),
      new Promise<string>((resolve) => setTimeout(() => resolve(""), 22000)),
    ]);
  } finally {
    stopped = true;
    await handle.stop?.().catch(() => {});
  }
}

async function prepareForReading(bytes: Uint8Array) {
  const image = sharp(bytes, { failOn: "error" }).rotate();
  const meta = await image.metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  let pipeline = image.clone();
  if (width > height * 1.3 && width > 400) {
    const left = Math.round(width * 0.4);
    pipeline = image.clone().extract({ left, top: 0, width: Math.max(1, width - left), height: Math.max(1, height) });
  }
  return pipeline.resize({ width: 1400, withoutEnlargement: true }).grayscale().normalize().png().toBuffer();
}
