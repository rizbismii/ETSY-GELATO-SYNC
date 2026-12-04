import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { SOLD_PRINTIFY_TEMPLATES } from "./daily-batch.ts";
import { isDesignTemplateId } from "./design-templates.ts";
import type { PrintRowBlank } from "./print-row-designs.ts";
import { deleteTemplateImage, templateImageDirectory } from "./template-image.ts";

/** Blueprint ids the shop already sells. Submit can create an unpublished Desk product for these. */
const SOLD_BY_BLUEPRINT: Record<number, string> = {
  6: "live_tee_bloom",
  66: "live_hoodie_bloom",
  282: "live_poster",
  284: "live_quote_breathe",
  540: "live_frame_kind",
  937: "live_canvas_harbour",
  1072: "live_sneaker_star",
  1219: "live_sneaker_star_w",
};

export type DeskProduct = PrintRowBlank & { blueprintId: number };

function productFile(root: string) {
  return path.join(templateImageDirectory(root), "desk-product.json");
}

export function deskProductFromCatalog(input: { blueprintId: number; title: string; brand: string; model: string }): DeskProduct {
  const blueprintId = input.blueprintId;
  if (!Number.isInteger(blueprintId) || blueprintId <= 0 || blueprintId > 1_000_000) {
    throw new Error("Choose a Printify product");
  }
  const title = input.title.trim().slice(0, 140);
  const brand = input.brand.trim().slice(0, 40);
  const model = input.model.trim().slice(0, 40);
  const product = [brand, model].filter(Boolean).join(" ") || "Printify";
  const sold = SOLD_PRINTIFY_TEMPLATES.find((row) => row.id === SOLD_BY_BLUEPRINT[blueprintId]);
  if (sold) {
    return {
      id: sold.id,
      blueprintId,
      name: title || sold.name,
      product: product === "Printify" ? sold.product : product,
      placement: sold.placement,
      size: sold.size,
      collar: sold.collar,
    };
  }
  return {
    id: `blueprint_${blueprintId}`,
    blueprintId,
    name: title || "Printify product",
    product,
    placement: "Front",
    size: "Printify",
    collar: false,
  };
}

export async function readDeskProduct(root = process.cwd()): Promise<DeskProduct | null> {
  try {
    const json = JSON.parse(await readFile(productFile(root), "utf8")) as Partial<DeskProduct>;
    if (!json || typeof json.id !== "string" || !isDesignTemplateId(json.id)) return null;
    if (!Number.isInteger(json.blueprintId) || (json.blueprintId as number) <= 0) return null;
    return {
      id: json.id,
      blueprintId: json.blueprintId as number,
      name: String(json.name || "Printify product").slice(0, 140),
      product: String(json.product || "Printify").slice(0, 80),
      placement: String(json.placement || "Front").slice(0, 40),
      size: String(json.size || "Printify").slice(0, 40),
      collar: json.collar === true,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    return null;
  }
}

/** The dropdown keeps this product and drops the previous one. */
export async function saveDeskProduct(product: DeskProduct, root = process.cwd()) {
  if (!isDesignTemplateId(product.id)) throw new Error("Choose a Printify product");
  const previous = await readDeskProduct(root);
  const dir = templateImageDirectory(root);
  await mkdir(dir, { recursive: true });
  await writeFile(productFile(root), `${JSON.stringify(product, null, 2)}\n`);
  if (previous && previous.id !== product.id) await deleteTemplateImage(previous.id, root);
  return product;
}
