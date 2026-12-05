import { CODED_CATALOG_DESIGN_BLANKS } from "./design-templates.ts";

/** Shown when Submit cannot place the design on the selected product. */
export const MISSING_DESK_VARIANT = "This product has no Printify blueprint or variant.";

export type DeskBlankSpec = {
  blueprintId: number;
  printProviderId: number;
  variantId: number;
  position: string;
  price: number;
};

type CatalogGet = (path: string) => Promise<unknown>;

function validId(value: unknown) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 1_000_000 ? id : 0;
}

function rowsOf(json: unknown) {
  if (Array.isArray(json)) return json;
  if (json && typeof json === "object" && Array.isArray((json as { data?: unknown }).data)) {
    return (json as { data: unknown[] }).data;
  }
  return [];
}

function variantsOf(json: unknown) {
  if (Array.isArray(json)) return json;
  if (json && typeof json === "object" && Array.isArray((json as { variants?: unknown }).variants)) {
    return (json as { variants: unknown[] }).variants;
  }
  return rowsOf(json);
}

function positionNames(value: unknown) {
  if (!value || typeof value !== "object") return [];
  const list = (value as { placeholders?: unknown }).placeholders;
  if (!Array.isArray(list)) return [];
  const names: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const position = (item as { position?: unknown }).position;
    if (typeof position !== "string") continue;
    const name = position.trim();
    if (name) names.push(name);
  }
  return names;
}

function positiveCents(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}

function frontPosition(names: string[]) {
  return names.find((name) => name.toLowerCase() === "front") || names[0] || "";
}

/** Blueprint for the product selected on the form, including a catalog id such as blueprint_80. */
export function blueprintIdForBlank(blankId: string, selected?: { id?: string; blueprintId?: number }) {
  if (selected?.id && selected.id === blankId) {
    const chosen = validId(selected.blueprintId);
    if (chosen) return chosen;
  }
  const coded = CODED_CATALOG_DESIGN_BLANKS.find((row) => row.id === blankId);
  if (coded) return coded.blueprintId;
  const match = /^blueprint_([1-9][0-9]*)$/.exec(blankId);
  if (!match) return 0;
  return validId(match[1]);
}

/** DTG print providers first. The rest follow, so a long sleeve is not stuck on embroidery. */
export function preferProviders(json: unknown) {
  const rows: { id: number; title: string }[] = [];
  for (const row of rowsOf(json)) {
    if (!row || typeof row !== "object") continue;
    const id = validId((row as { id?: unknown }).id);
    if (!id) continue;
    const title = typeof (row as { title?: unknown }).title === "string" ? (row as { title: string }).title.trim() : "";
    rows.push({ id, title: title || "Printify" });
  }
  const dtg = rows.filter((row) => /dtg/i.test(row.title));
  const rest = rows.filter((row) => !/dtg/i.test(row.title));
  return [...dtg, ...rest].slice(0, 6);
}

/** One enabled catalog variant. Cost is the unpublished product price, in cents. */
export function pickCatalogVariant(json: unknown) {
  const shared = positionNames(json);
  for (const row of variantsOf(json)) {
    if (!row || typeof row !== "object") continue;
    const id = validId((row as { id?: unknown }).id);
    if (!id) continue;
    const position = frontPosition([...positionNames(row), ...shared]);
    const price = positiveCents((row as { cost?: unknown }).cost) || positiveCents((row as { price?: unknown }).price);
    if (!position || !price) continue;
    return { id, position, price };
  }
  return null;
}

function tokenError(error: unknown) {
  return /personal access token/i.test((error as Error).message || "");
}

/** Read one print provider and one variant for a catalog blueprint. Null when either is missing. */
export async function resolveDeskBlank(blueprintId: number, get: CatalogGet): Promise<DeskBlankSpec | null> {
  const id = validId(blueprintId);
  if (!id) return null;
  let providers: unknown;
  try {
    providers = await get(`/catalog/blueprints/${id}/print_providers.json`);
  } catch (error) {
    if (tokenError(error)) throw error;
    return null;
  }
  for (const provider of preferProviders(providers)) {
    let variants: unknown;
    try {
      variants = await get(`/catalog/blueprints/${id}/print_providers/${provider.id}/variants.json`);
    } catch (error) {
      if (tokenError(error)) throw error;
      continue;
    }
    const picked = pickCatalogVariant(variants);
    if (!picked) continue;
    return {
      blueprintId: id,
      printProviderId: provider.id,
      variantId: picked.id,
      position: picked.position,
      price: picked.price,
    };
  }
  return null;
}
