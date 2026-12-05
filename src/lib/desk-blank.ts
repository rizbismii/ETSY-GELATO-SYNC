import { CODED_CATALOG_DESIGN_BLANKS } from "./design-templates.ts";

/** Shown when Submit cannot place the design on the selected product. */
export const MISSING_DESK_VARIANT = "This product has no Printify blueprint or variant.";

/** Catalog rows omit cost. Unpublished products still send a price in cents (USD 12.83). */
export const DESK_CATALOG_PRICE_CENTS = 1283;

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

function decorationMethods(value: unknown) {
  if (!value || typeof value !== "object") return [];
  const list = (value as { decoration_methods?: unknown }).decoration_methods;
  if (!Array.isArray(list)) return [];
  return list.filter((method): method is string => typeof method === "string" && method.trim().length > 0);
}

function isDtg(value: string) {
  return /dtg/i.test(value);
}

type PrintSpot = { position: string; method: string };

function printSpots(value: unknown): PrintSpot[] {
  if (!value || typeof value !== "object") return [];
  const list = (value as { placeholders?: unknown }).placeholders;
  if (!Array.isArray(list)) return [];
  const spots: PrintSpot[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const position = (item as { position?: unknown }).position;
    if (typeof position !== "string") continue;
    const name = position.trim();
    if (!name) continue;
    const method = (item as { decoration_method?: unknown }).decoration_method;
    spots.push({ position: name, method: typeof method === "string" ? method.trim() : "" });
  }
  return spots;
}

/** Front DTG when the catalog offers it, then any front, then the first print area. */
function choosePosition(row: object, shared: string[]) {
  const spots = [...printSpots(row), ...shared.map((position) => ({ position, method: "" }))];
  const frontDtg = spots.find((spot) => spot.position.toLowerCase() === "front" && (isDtg(spot.method) || !spot.method));
  if (frontDtg) return frontDtg.position;
  const front = spots.find((spot) => spot.position.toLowerCase() === "front");
  if (front) return front.position;
  return spots[0]?.position || "";
}

function optionValue(row: object, kind: "color" | "size") {
  const options = (row as { options?: unknown }).options;
  if (options && typeof options === "object" && !Array.isArray(options)) {
    const direct = (options as Record<string, unknown>)[kind];
    if (typeof direct === "string" && direct.trim()) return direct.trim();
  }
  const title = typeof (row as { title?: unknown }).title === "string" ? (row as { title: string }).title : "";
  const parts = title.split("/").map((part) => part.trim());
  return (kind === "color" ? parts[0] : parts[1]) || "";
}

function inStock(row: object) {
  return (row as { is_available?: unknown }).is_available !== false;
}

/** Lower is a better default: the catalog default, then white medium, then white. */
function variantRank(row: object) {
  if ((row as { is_default?: unknown }).is_default === true) return 0;
  const color = optionValue(row, "color");
  const size = optionValue(row, "size").toLowerCase();
  const white = /\bwhite\b/i.test(color);
  const medium = size === "m" || size === "medium";
  if (white && medium) return 1;
  if (white) return 2;
  return 3;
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
  const rows: { id: number; title: string; dtg: boolean }[] = [];
  for (const row of rowsOf(json)) {
    if (!row || typeof row !== "object") continue;
    const id = validId((row as { id?: unknown }).id);
    if (!id) continue;
    const title = typeof (row as { title?: unknown }).title === "string" ? (row as { title: string }).title.trim() : "";
    const dtg = isDtg(title) || decorationMethods(row).some((method) => isDtg(method));
    rows.push({ id, title: title || "Printify", dtg });
  }
  const dtg = rows.filter((row) => row.dtg);
  const rest = rows.filter((row) => !row.dtg);
  return [...dtg, ...rest].slice(0, 6).map(({ id, title }) => ({ id, title }));
}

/**
 * One in-stock catalog variant to enable as the product default.
 * The catalog page lists placeholders and leaves off cost, which is enough for a known blank.
 */
export function pickCatalogVariant(json: unknown) {
  const shared = positionNames(json);
  let best: { id: number; position: string; price: number; rank: number } | null = null;
  for (const row of variantsOf(json)) {
    if (!row || typeof row !== "object") continue;
    if (!inStock(row)) continue;
    const id = validId((row as { id?: unknown }).id);
    if (!id) continue;
    const position = choosePosition(row, shared);
    if (!position) continue;
    const price =
      positiveCents((row as { cost?: unknown }).cost) ||
      positiveCents((row as { price?: unknown }).price) ||
      DESK_CATALOG_PRICE_CENTS;
    const rank = variantRank(row);
    if (!best || rank < best.rank) best = { id, position, price, rank };
  }
  if (!best) return null;
  return { id: best.id, position: best.position, price: best.price };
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
