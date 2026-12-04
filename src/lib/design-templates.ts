import { SOLD_PRINTIFY_TEMPLATES, type PrintGround } from "./daily-batch.ts";
import { FERNORA_PRINTIFY_STARTERS } from "./printify-products.ts";

export const OWN_BLANK_TITLE = "Each design on its own blank";

/**
 * The dropdown is the coded blanks, plus a named catalog blueprint when the
 * catalog response matches it, plus a shop product when a token can list it.
 * A catalog blueprint that is not named here stays out unless the shop list
 * returns it.
 */
export const CODED_BLANK_LIMIT_NOTE =
  "This dropdown only knows blanks already coded on the desk. A new catalog product will not appear until it is in that list. A product the connected shop has added appears only when a Printify token can list it.";

export type DesignPrintifyTemplate = {
  id: string;
  name: string;
  product: string;
  placement: string;
  size: string;
  ground: PrintGround;
  mockup: string;
  collar: boolean;
};

export type CatalogBlueprint = {
  id: number;
  title: string;
  brand: string;
  model: string;
};

export type ShopDesignProduct = {
  id: string;
  title: string;
  blueprintId: number;
  image?: string;
};

/** Catalog blanks the desk can offer. Shown only when the catalog returns the same blueprint. */
export const CODED_CATALOG_DESIGN_BLANKS = [
  {
    id: "catalog_gildan_2400",
    blueprintId: 80,
    name: "Unisex Ultra Cotton Long Sleeve Tee",
    product: "Gildan 2400",
    brand: "Gildan",
    model: "2400",
    titleIncludes: "Long Sleeve",
    placement: "Front",
    size: "2835×3239",
    ground: "transparent" as const,
    mockup: "https://images.printify.com/66c436f540af02f3cd0aa5b4",
    collar: false,
  },
] as const;

export function printifyTemplateTitle(template: { name: string; product: string } | null) {
  if (!template) return OWN_BLANK_TITLE;
  return `${template.name} · ${template.product}`;
}

/** Plain notice for the selected template, including each design on its own blank. */
export function printifyTemplateNotice(template: { name: string; product: string } | null) {
  return `${printifyTemplateTitle(template)} is selected.`;
}

export function isDesignTemplateId(id: string) {
  if (SOLD_PRINTIFY_TEMPLATES.some((row) => row.id === id)) return true;
  if (CODED_CATALOG_DESIGN_BLANKS.some((row) => row.id === id)) return true;
  return /^shop_[0-9]+$/.test(id) || /^blueprint_[1-9][0-9]*$/.test(id);
}

function codedBlankTemplate(blank: (typeof CODED_CATALOG_DESIGN_BLANKS)[number]): DesignPrintifyTemplate {
  return {
    id: blank.id,
    name: blank.name,
    product: blank.product,
    placement: blank.placement,
    size: blank.size,
    ground: blank.ground,
    mockup: blank.mockup,
    collar: blank.collar,
  };
}

export function catalogBlueprintMatches(
  row: CatalogBlueprint,
  blank: (typeof CODED_CATALOG_DESIGN_BLANKS)[number],
) {
  return (
    row.id === blank.blueprintId &&
    row.brand.trim().toLowerCase() === blank.brand.toLowerCase() &&
    String(row.model).trim() === blank.model &&
    row.title.toLowerCase().includes(blank.titleIncludes.toLowerCase())
  );
}

/** Sold blanks, catalog blanks the response confirms, and shop products on a new blueprint. */
export function mergePrintifyDesignTemplates(input: {
  blueprints: readonly CatalogBlueprint[];
  shopProducts: readonly ShopDesignProduct[];
}) {
  const templates: DesignPrintifyTemplate[] = SOLD_PRINTIFY_TEMPLATES.map((row) => ({ ...row }));
  const covered = new Set(FERNORA_PRINTIFY_STARTERS.map((row) => row.blueprintId));
  for (const blank of CODED_CATALOG_DESIGN_BLANKS) {
    const hit = input.blueprints.find((row) => catalogBlueprintMatches(row, blank));
    if (!hit || covered.has(blank.blueprintId)) continue;
    covered.add(blank.blueprintId);
    templates.push(codedBlankTemplate(blank));
  }
  for (const product of input.shopProducts) {
    if (!product.blueprintId || covered.has(product.blueprintId)) continue;
    const title = product.title.trim();
    if (!title) continue;
    covered.add(product.blueprintId);
    templates.push({
      id: `shop_${product.blueprintId}`,
      name: title,
      product: "Printify",
      placement: "Front",
      size: "Printify",
      ground: "transparent",
      mockup: product.image?.startsWith("https://") ? product.image : "",
      collar: false,
    });
  }
  return templates;
}

/** Desk actions keep a coded catalog blank even if this request could not re-check the catalog. */
export function withCodedDesignTemplates(visible: readonly DesignPrintifyTemplate[]) {
  const byId = new Map(visible.map((row) => [row.id, row]));
  for (const blank of CODED_CATALOG_DESIGN_BLANKS) {
    if (byId.has(blank.id)) continue;
    byId.set(blank.id, codedBlankTemplate(blank));
  }
  return [...byId.values()];
}
