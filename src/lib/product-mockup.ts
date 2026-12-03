import { mkdir, writeFile } from "node:fs/promises";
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
import { parseTemplateImageId, readTemplateImage } from "./template-image.ts";

const MOCKUP_NAME = /^[a-z0-9]+(?:[-_][a-z0-9]+)*-mockup\.png$/;

const MISSING_BOTH = "Add a desk design image and a product image before making a mockup";
const MISSING_DESIGN = "Add a desk design image before making a mockup";
const MISSING_BLANK = "Add a product image for this template before making a mockup";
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
  const blank = await readTemplateImage(templateId, root);
  const hasDesign = Boolean(design?.byteLength);
  const hasBlank = Boolean(blank?.bytes.byteLength);
  if (!hasDesign && !hasBlank) throw new Error(MISSING_BOTH);
  if (!hasDesign) throw new Error(MISSING_DESIGN);
  if (!hasBlank) throw new Error(MISSING_BLANK);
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
  const blank = await readTemplateImage(plan.templateId, root);
  if (!design?.byteLength || !blank?.bytes.byteLength) throw new Error(MISSING_BOTH);
  const png = await compositeProductMockup(blank.bytes, design);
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
    const base = sharp(blank, { failOn: "error" }).rotate();
    const meta = await base.clone().metadata();
    const width = meta.width;
    const height = meta.height;
    if (!width || !height) throw new Error(UNREADABLE);
    const span = Math.max(1, Math.round(Math.min(width, height) * 0.58));
    const art = await sharp(design, { failOn: "error" })
      .rotate()
      .resize(span, span, { fit: "inside" })
      .png()
      .toBuffer();
    const artMeta = await sharp(art).metadata();
    const artWidth = artMeta.width || 1;
    const artHeight = artMeta.height || 1;
    const left = Math.max(0, Math.round((width - artWidth) / 2));
    const top = Math.max(0, Math.round((height - artHeight) / 2));
    return new Uint8Array(await base.composite([{ input: art, left, top }]).png().toBuffer());
  } catch (error) {
    if (error instanceof Error && error.message === UNREADABLE) throw error;
    throw new Error(UNREADABLE);
  }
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

async function findDeskDesignBytes(root: string, designId: string) {
  const image =
    (await findDeskDesignImage(deskBatchDirectory(root), designId)) ||
    (await findDeskDesignImage(legacyPublicDeskDirectory(root), designId));
  return image?.bytes.byteLength ? image.bytes : null;
}
