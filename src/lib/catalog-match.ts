export type CatalogHit = {
  blueprintId: number;
  title: string;
  brand: string;
  model: string;
};

export const NO_CATALOG_MATCH = "Printify did not return a matching product. The form is still here.";

export function catalogLabel(hit: { title: string; brand: string; model: string }) {
  const product = [hit.brand, hit.model].filter(Boolean).join(" ");
  return product ? `${hit.title} · ${product}` : hit.title;
}

function norm(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function hasToken(hay: string, token: string) {
  if (token.length < 2) return false;
  return ` ${hay} `.includes(` ${token} `);
}

/**
 * Pick the catalog blueprint named in a page screenshot.
 * A short fragment such as "tee" does not match. The full title, or the brand and model together, does.
 */
export function matchCatalogText(text: string, products: readonly CatalogHit[]) {
  const hay = norm(text);
  if (hay.length < 3) return null;
  let best: { hit: CatalogHit; score: number } | null = null;
  for (const hit of products) {
    const title = norm(hit.title);
    const brand = norm(hit.brand);
    const model = norm(hit.model);
    const words = title.split(" ").filter(Boolean);
    let score = 0;
    if (words.length >= 3 && title.length >= 12 && hay.includes(title)) score += 100 + title.length;
    if (brand.length >= 3 && hasToken(hay, brand) && hasToken(hay, model)) score += 90 + model.length;
    if (score > (best?.score || 0)) best = { hit, score };
  }
  return best && best.score >= 90 ? best.hit : null;
}

export function resolveUploadedProduct(input: {
  text: string;
  products: readonly CatalogHit[];
  unavailable: boolean;
  picked?: CatalogHit | null;
}): { hit: CatalogHit | null; reason: "match" | "picked" | "unavailable" | "none" } {
  if (!input.unavailable) {
    const matched = matchCatalogText(input.text, input.products);
    if (matched) return { hit: matched, reason: "match" };
  }
  const picked = input.picked;
  if (picked && Number.isInteger(picked.blueprintId) && picked.blueprintId > 0 && picked.title.trim()) {
    return { hit: picked, reason: "picked" };
  }
  if (input.unavailable) return { hit: null, reason: "unavailable" };
  return { hit: null, reason: "none" };
}
