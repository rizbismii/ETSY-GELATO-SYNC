import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { prepareDailyBatch } from "./daily-batch.ts";
import {
  deskBatchDirectory,
  findDeskDesignImage,
  isInsideDesk,
  legacyPublicDeskDirectory,
  resolveDeskBatchName,
} from "./daily-batch-desk.ts";
import {
  ADD_DESIGN_IMAGE_FIRST,
  ADD_TEMPLATE_PRODUCT_IMAGE_FIRST,
  catalogProductPhotoUrl,
  isLocalCatalogProductPhoto,
} from "./product-mockup-plan.ts";
import { artworkAnchor, inspectProductPhoto, type PhotoBox } from "./product-photo.ts";
import { parseTemplateImageId, readTemplateImage } from "./template-image.ts";

const MOCKUP_NAME = /^[a-z0-9]+(?:[-_][a-z0-9]+)*-mockup\.png$/;

const UNREADABLE = "Could not read the desk design image or the product image";

export type ProductMockupPlan = {
  designId: string;
  templateId: string;
  fileName: string;
  scope: "desk";
  publish: false;
};

/** Desk-only composite. A plan never publishes and never writes a file. */
export async function planProductMockup(input: {
  designId: string;
  templateId: string;
  root?: string;
}): Promise<ProductMockupPlan> {
  const designId = knownDesignId(input.designId);
  const templateId = parseTemplateImageId(input.templateId);
  const root = input.root ?? process.cwd();
  const design = await findDeskDesignBytes(root, designId);
  const blank = await findTemplateProductBytes(root, designId, templateId);
  if (!design?.byteLength) throw new Error(ADD_DESIGN_IMAGE_FIRST);
  if (!blank?.byteLength) throw new Error(ADD_TEMPLATE_PRODUCT_IMAGE_FIRST);
  return {
    designId,
    templateId,
    fileName: mockupFileName(designId, templateId),
    scope: "desk",
    publish: false,
  };
}

/**
 * Composites the desk design onto the blank product image and saves a PNG
 * under data/daily-batch. Catalog, Printify, Etsy, and Shopify stay as they are.
 */
export async function runProductMockup(input: {
  designId: string;
  templateId: string;
  root?: string;
}) {
  const plan = await planProductMockup(input);
  if (plan.publish !== false || plan.scope !== "desk") throw new Error("Mockup stays on this desk");
  const root = input.root ?? process.cwd();
  const design = await findDeskDesignBytes(root, plan.designId);
  const blank = await findTemplateProductBytes(root, plan.designId, plan.templateId);
  if (!design?.byteLength) throw new Error(ADD_DESIGN_IMAGE_FIRST);
  if (!blank?.byteLength) throw new Error(ADD_TEMPLATE_PRODUCT_IMAGE_FIRST);
  const png = await compositeProductMockup(blank, design);
  await writeProductMockup(deskBatchDirectory(root), plan.fileName, png);
  return plan;
}

export function mockupFileName(designId: string, templateId: string) {
  const name = `${knownDesignId(designId)}-${parseTemplateImageId(templateId)}-mockup.png`;
  if (!MOCKUP_NAME.test(name)) throw new Error("Unknown design");
  return name;
}

export async function compositeProductMockup(blank: Uint8Array, design: Uint8Array) {
  try {
    const photo = await inspectProductPhoto(blank);
    if (photo.kind === "garment" && photo.box) return await compositeOnBox(blank, design, photo.box);
    return await compositeCentered(blank, design);
  } catch (error) {
    if (error instanceof Error && error.message === UNREADABLE) throw error;
    throw new Error(UNREADABLE);
  }
}

/** Artwork centred on the whole photo. Used for a flat image and for a catalog-page photo. */
async function compositeCentered(blank: Uint8Array, design: Uint8Array) {
  const base = sharp(blank, { failOn: "error" }).rotate();
  const meta = await base.clone().metadata();
  const width = meta.width;
  const height = meta.height;
  if (!width || !height) throw new Error(UNREADABLE);
  const span = Math.max(1, Math.round(Math.min(width, height) * 0.58));
  return placeArt(base, design, span, width / 2, height / 2, width, height);
}

/** Artwork on the garment, not on the empty ground around it. */
async function compositeOnBox(blank: Uint8Array, design: Uint8Array, box: PhotoBox) {
  const base = sharp(blank, { failOn: "error" }).rotate();
  const meta = await base.clone().metadata();
  const width = meta.width;
  const height = meta.height;
  if (!width || !height) throw new Error(UNREADABLE);
  const anchor = artworkAnchor(box);
  return placeArt(base, design, anchor.span, anchor.x, anchor.y, width, height);
}

async function placeArt(
  base: ReturnType<typeof sharp>,
  design: Uint8Array,
  span: number,
  centerX: number,
  centerY: number,
  width: number,
  height: number,
) {
  const art = await sharp(design, { failOn: "error" })
    .rotate()
    .resize(span, span, { fit: "inside" })
    .png()
    .toBuffer();
  const artMeta = await sharp(art).metadata();
  const artWidth = artMeta.width || 1;
  const artHeight = artMeta.height || 1;
  const left = Math.max(0, Math.min(width - artWidth, Math.round(centerX - artWidth / 2)));
  const top = Math.max(0, Math.min(height - artHeight, Math.round(centerY - artHeight / 2)));
  return new Uint8Array(await base.composite([{ input: art, left, top }]).png().toBuffer());
}

async function writeProductMockup(dir: string, fileName: string, bytes: Uint8Array) {
  await mkdir(dir, { recursive: true });
  const target = resolveDeskBatchName(dir, fileName);
  if (!isInsideDesk(dir, target) || path.dirname(target) !== path.resolve(dir)) {
    throw new Error("Mockup stays on this desk");
  }
  await writeFile(target, bytes);
}

function knownDesignId(value: string) {
  const designId = value.trim();
  const allowed = new Set(prepareDailyBatch().map((row) => row.id));
  if (!allowed.has(designId)) throw new Error("Unknown design");
  return designId;
}

/** Desk upload wins. Otherwise read the template's catalog product photo. Never writes that photo. */
async function findTemplateProductBytes(root: string, designId: string, templateId: string) {
  const desk = await readTemplateImage(templateId, root);
  if (desk?.bytes.byteLength) return desk.bytes;
  return readCatalogProductPhoto(root, catalogProductPhotoUrl(designId, templateId));
}

async function readCatalogProductPhoto(root: string, mockupUrl: string) {
  if (!isLocalCatalogProductPhoto(mockupUrl)) return null;
  const name = path.basename(mockupUrl);
  const dir = path.resolve(path.join(root, "public", "catalog"));
  const target = path.resolve(dir, name);
  if (path.dirname(target) !== dir) return null;
  try {
    const bytes = await readFile(target);
    return bytes.byteLength ? bytes : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function findDeskDesignBytes(root: string, designId: string) {
  const image =
    (await findDeskDesignImage(deskBatchDirectory(root), designId)) ||
    (await findDeskDesignImage(legacyPublicDeskDirectory(root), designId));
  return image?.bytes.byteLength ? image.bytes : null;
}
