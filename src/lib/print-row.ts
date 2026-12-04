import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { deskDesignTitle } from "./daily-batch.ts";
import { readDeskProduct, type DeskProduct } from "./desk-product.ts";
import { inspectProductPhoto } from "./product-photo.ts";
import {
  clearDeskBatch,
  deskBatchDirectory,
  findDeskDesignImage,
  isInsideDesk,
  isLiveCatalogPath,
  legacyPublicDeskDirectory,
  listDeskMedia,
  resolveDeskBatchFile,
  resolveDeskBatchName,
  writeDeskDesignImage,
} from "./daily-batch-desk.ts";
import { deskTemplateDirectory } from "./desk-templates.ts";
import { compositeProductMockup } from "./product-mockup.ts";
import {
  MISSING_IMAGE_KEY,
  editAsksForMockup,
  parsePrintRowBlank,
  parsePrintRowTheme,
  parsePrintRowWords,
  printRowDesignIds,
  printRowDesigns,
  printRowMockupName,
  type PrintRowDesign,
  type PrintRowTheme,
  type PrintRowWords,
} from "./print-row-designs.ts";
import { readTemplateImage } from "./template-image.ts";

export { MISSING_IMAGE_KEY };

const RESET_MARKER = "print-row-reset.json";

type DrawImage = (prompt: string, reference: Uint8Array | undefined, apiKey?: string) => Promise<Uint8Array>;

/**
 * First visit of this page clears older desk copies once.
 * The live shop catalog is not one of these folders and is never cleared.
 */
export async function resetOlderDeskDesigns(root = process.cwd()) {
  const marker = path.join(root, "data", RESET_MARKER);
  try {
    await readFile(marker, "utf8");
    return { cleared: false as const, removed: [] as string[] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const removed = [
    ...(await clearDeskBatch(deskBatchDirectory(root))),
    ...(await clearDeskBatch(legacyPublicDeskDirectory(root))),
    ...(await clearDeskBatch(deskTemplateDirectory(root))),
  ];
  await mkdir(path.dirname(marker), { recursive: true });
  await writeFile(marker, `${JSON.stringify({ clearedAt: new Date().toISOString(), scope: "desk" })}\n`);
  return { cleared: true as const, removed };
}

/** Sharp resizes and saves a PNG. It does not draw the artwork. */
export async function resizeDeskPng(bytes: Uint8Array) {
  try {
    const png = await sharp(bytes, { failOn: "error" })
      .rotate()
      .resize(1024, 1024, { fit: "inside" })
      .png()
      .toBuffer();
    return new Uint8Array(png);
  } catch {
    throw new Error("Could not save the PNG on this desk");
  }
}

export async function readPrintRowDesk(root = process.cwd()) {
  const names = (await listDeskMedia(deskBatchDirectory(root))).map((item) => path.basename(item).toLowerCase());
  const images: Record<string, boolean> = {};
  const mockups: Record<string, boolean> = {};
  for (const id of printRowDesignIds()) {
    const key = id.toLowerCase();
    images[id] = names.some((name) => name.replace(/\.(png|jpe?g|webp)$/i, "") === key);
    mockups[id] = names.some((name) => name.startsWith(`${key}-`) && name.endsWith("-mockup.png"));
  }
  const product = await readDeskProduct(root);
  const productImages: Record<string, boolean> = {};
  let catalogPage = false;
  if (product) {
    const image = await readTemplateImage(product.id, root);
    productImages[product.id] = Boolean(image?.bytes.byteLength);
    if (image?.bytes.byteLength) {
      try {
        catalogPage = (await inspectProductPhoto(image.bytes)).kind === "catalog-page";
      } catch {
        catalogPage = false;
      }
    }
  }
  return { images, mockups, productImages, product, catalogPage, scope: "desk" as const };
}

export async function generatePrintRow(input: {
  theme: PrintRowTheme;
  blankId: string;
  words?: PrintRowWords;
  root?: string;
  imageKeySet?: boolean;
  pollinationsApiKey?: string;
  draw?: DrawImage;
}) {
  const root = input.root ?? process.cwd();
  const stored = await readDeskProduct(root);
  const blank = stored?.id === input.blankId ? stored : undefined;
  const rows = printRowDesigns(input.theme, input.blankId, { words: parsePrintRowWords(input.words), blank });
  if (rows.length !== 16) throw new Error("A row is 16 designs");
  const product = await readTemplateImage(input.blankId, root);
  if (!product?.bytes.byteLength) throw new Error("Upload a product image first");
  assertImageKey(input);
  const draw = input.draw ?? defaultDraw;
  const dir = deskBatchDirectory(root);
  const saved: string[] = [];
  for (const row of rows) {
    const art = await draw(row.prompt, undefined, input.pollinationsApiKey);
    await saveDeskArtwork(dir, row, art, product.bytes, row.prompt);
    saved.push(row.id);
  }
  return { saved, scope: "desk" as const, publish: false as const };
}

export async function editPrintRow(input: {
  id: string;
  theme: PrintRowTheme;
  blankId: string;
  prompt: string;
  root?: string;
  imageKeySet?: boolean;
  pollinationsApiKey?: string;
  draw?: DrawImage;
}) {
  const text = input.prompt.trim();
  if (!text) throw new Error("Write a prompt for this design");
  if (text.length > 4000) throw new Error("Prompt is too long");
  const root = input.root ?? process.cwd();
  const saved = await readDeskProduct(root);
  const blank = saved?.id === input.blankId ? saved : undefined;
  const row = printRowDesigns(input.theme, input.blankId, { blank }).find((item) => item.id === input.id);
  if (!row) throw new Error("Unknown design");
  const product = await readTemplateImage(input.blankId, root);
  if (!product?.bytes.byteLength) throw new Error("Upload a product image first");
  const dir = deskBatchDirectory(root);
  if (editAsksForMockup(text)) {
    const design = await findDeskDesignImage(dir, row.id);
    if (!design?.bytes.byteLength) throw new Error("Generate this design before adding a mockup");
    const png = await compositeProductMockup(product.bytes, design.bytes);
    const fileName = printRowMockupName(row.id, input.blankId);
    await writeNamedDeskPng(dir, fileName, png);
    return { id: row.id, kind: "mockup" as const, file: fileName, scope: "desk" as const, publish: false as const };
  }
  assertImageKey(input);
  const current = await findDeskDesignImage(dir, row.id);
  const draw = input.draw ?? defaultDraw;
  const art = await draw(text, current?.bytes.byteLength ? current.bytes : undefined, input.pollinationsApiKey);
  await saveDeskArtwork(dir, row, art, product.bytes, text);
  return { id: row.id, kind: "design" as const, scope: "desk" as const, publish: false as const };
}

export function printRowCheckedRows(
  theme: string,
  blankId: string,
  checked: readonly string[],
  words?: PrintRowWords,
  blank?: DeskProduct | null,
) {
  const id = parsePrintRowBlank(blankId).id;
  return printRowDesigns(parsePrintRowTheme(theme), id, {
    words: parsePrintRowWords(words),
    blank: blank?.id === id ? blank : undefined,
  }).filter((row) => checked.includes(row.id));
}

export function printRowDeskTitle(design: PrintRowDesign) {
  return deskDesignTitle(design);
}

function assertImageKey(input: { imageKeySet?: boolean; pollinationsApiKey?: string; draw?: DrawImage }) {
  if (input.draw) return;
  if (input.pollinationsApiKey?.trim()) return;
  if (!input.imageKeySet) throw new Error(MISSING_IMAGE_KEY);
}

async function defaultDraw(prompt: string, reference: Uint8Array | undefined, apiKey?: string) {
  const { generatePollinationsImage } = await import("./pollinations-image.ts");
  return generatePollinationsImage({ prompt, reference, apiKey });
}

/** Sharp resizes the returned art, composites it onto the product photo, and saves both PNGs on the desk. */
async function saveDeskArtwork(
  dir: string,
  row: PrintRowDesign,
  art: Uint8Array,
  product: Uint8Array,
  prompt: string,
) {
  const png = await resizeDeskPng(art);
  await writeDeskDesignImage(dir, row.id, png, "png");
  await writeDesignRecord(dir, { ...row, prompt });
  const mockup = await compositeProductMockup(product, png);
  await writeNamedDeskPng(dir, printRowMockupName(row.id, row.blankId), mockup);
}

async function writeDesignRecord(dir: string, row: PrintRowDesign) {
  const target = resolveDeskBatchFile(dir, row.id);
  await mkdir(dir, { recursive: true });
  await writeFile(
    target,
    `${JSON.stringify(
      {
        id: row.id,
        theme: row.theme,
        themeLabel: row.themeLabel,
        blankId: row.blankId,
        blankName: row.blankName,
        title: row.title,
        prompt: row.prompt,
        collar: row.collar?.file ?? null,
        savedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
}

async function writeNamedDeskPng(dir: string, fileName: string, bytes: Uint8Array) {
  await mkdir(dir, { recursive: true });
  const target = resolveDeskBatchName(dir, fileName);
  if (!isInsideDesk(dir, target) || isLiveCatalogPath(target, dir)) {
    throw new Error("Mockup stays on this desk");
  }
  await writeFile(target, bytes);
}
