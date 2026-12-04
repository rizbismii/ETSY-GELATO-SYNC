/**
 * Read-only Printify catalog prices. This module does not create or publish products.
 * Shipping includes every country Printify returns, not only New Zealand.
 */

import { matchCatalogText, type CatalogHit } from "./catalog-match.ts";

const API = "https://api.printify.com/v1/catalog/blueprints";
const API_V2 = "https://api.printify.com/v2/catalog/blueprints";

export type { CatalogHit };

export const MISSING_PRINTIFY_TOKEN =
  "Save a Printify token on Connections to show the printing price and the shipping price.";
export const MISSING_PRINT_PRICE = "Printify did not return a printing price for this product.";
export const MISSING_SHIP_PRICE = "Printify did not return a shipping price.";
export const MISSING_DESCRIPTION = "Printify did not return a description for this product.";
export const CATALOG_UNAVAILABLE = "Printify did not return products. The form is still here.";
export const PRINTIFY_PAGE_INSTEAD_OF_DATA = "Printify returned a page instead of data. The form is still here.";

export type QuoteColor = { name: string; hex: string };

export type PrintifyQuote = {
  blueprintId: number;
  description: string;
  productionLabel: string | null;
  printingLabel: string | null;
  colors: QuoteColor[];
  shippingLabel: string | null;
  note: string | null;
};

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

type BlueprintRow = CatalogHit & { description?: string };

type ReadBody = { json: unknown | null; html: boolean };

const COLOR_HEX: Record<string, string> = {
  white: "#ffffff",
  black: "#111111",
  navy: "#1a2237",
  red: "#b42318",
  blue: "#1d4e89",
  green: "#1f7a4d",
  grey: "#b5b5b5",
  gray: "#b5b5b5",
  pink: "#f4b6c2",
  yellow: "#f2d34a",
  orange: "#e07a2f",
  purple: "#6b4c9a",
  brown: "#6b4423",
  maroon: "#6e2430",
  sand: "#e6d3b3",
  natural: "#f3ead8",
  ash: "#f6f6f6",
  charcoal: "#36454f",
  gold: "#c5a15a",
  silver: "#c0c0c0",
  royal: "#4169e1",
  forest: "#228b22",
};

const COUNTRY_NAMES: Record<string, string> = {
  US: "the United States",
  CA: "Canada",
  GB: "the United Kingdom",
  UK: "the United Kingdom",
  AU: "Australia",
  NZ: "New Zealand",
  DE: "Germany",
  FR: "France",
  IE: "Ireland",
  JP: "Japan",
  EU: "the European Union",
  REST_OF_THE_WORLD: "the rest of the world",
  ROW: "the rest of the world",
};

const COUNTRY_ORDER = ["US", "CA", "GB", "UK", "AU", "NZ", "IE", "DE", "FR", "JP", "EU", "REST_OF_THE_WORLD", "ROW"];

function usableToken(value?: string | null) {
  const token = value?.trim() || "";
  return token.length >= 20 ? token : "";
}

function headers(token: string) {
  return {
    Accept: "application/json",
    "User-Agent": "Pressroom/1.0",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function readBody(url: string, token: string, fetchImpl: FetchLike): Promise<ReadBody> {
  try {
    const response = await fetchImpl(url, { headers: headers(token), signal: AbortSignal.timeout(12000) });
    const raw = await response.text();
    const html = raw.trimStart().startsWith("<");
    if (!response.ok || html) return { json: null, html };
    try {
      return { json: JSON.parse(raw) as unknown, html: false };
    } catch {
      return { json: null, html: raw.trimStart().startsWith("<") };
    }
  } catch {
    return { json: null, html: false };
  }
}

export function plainPrintifyText(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 700);
}

function usdFromCents(cents: number) {
  return (cents / 100).toFixed(2);
}

function asList(json: unknown): unknown[] {
  if (Array.isArray(json)) return json;
  if (json && typeof json === "object" && Array.isArray((json as { data?: unknown }).data)) {
    return (json as { data: unknown[] }).data;
  }
  if (json && typeof json === "object" && Array.isArray((json as { variants?: unknown }).variants)) {
    return (json as { variants: unknown[] }).variants;
  }
  return [];
}

function blueprintId(value: unknown) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0 || id > 1_000_000) return 0;
  return id;
}

function blueprintRow(value: unknown): BlueprintRow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { id?: unknown; title?: unknown; brand?: unknown; model?: unknown; description?: unknown };
  const id = blueprintId(row.id);
  if (!id) return null;
  return {
    blueprintId: id,
    title: typeof row.title === "string" ? row.title.trim() : "",
    brand: typeof row.brand === "string" ? row.brand.trim() : "",
    model: row.model == null ? "" : String(row.model).trim(),
    description: typeof row.description === "string" ? row.description : "",
  };
}

function money(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return Math.round(value);
  if (!value || typeof value !== "object") return null;
  const row = value as { cost?: unknown; amount?: unknown };
  if (typeof row.cost === "number" && Number.isFinite(row.cost) && row.cost > 0) return Math.round(row.cost);
  if (typeof row.amount === "number" && Number.isFinite(row.amount) && row.amount > 0) return Math.round(row.amount);
  return null;
}

type PricedVariant = { production: number | null; print: number | null; color: string | null };

function pricedVariant(value: unknown): PricedVariant | null {
  if (!value || typeof value !== "object") return null;
  const row = value as {
    cost?: unknown;
    price?: unknown;
    print_price?: unknown;
    costs?: { blank?: unknown; printing?: unknown; total?: unknown };
    options?: { color?: unknown; colour?: unknown };
  };
  const blank = money(row.costs?.blank);
  const printing = money(row.costs?.printing) ?? money(row.print_price);
  const retail = money(row.price);
  const total = money(row.cost) ?? money(row.costs?.total);
  const production = blank ?? total;
  const printPrice = printing ?? (retail !== null && retail !== production ? retail : null) ?? total;
  const colorRaw = row.options?.color ?? row.options?.colour;
  const color = typeof colorRaw === "string" ? colorRaw.trim() : "";
  if (!production && !printPrice && !color) return null;
  return { production, print: printPrice, color: color || null };
}

function colorHex(name: string) {
  const key = name.toLowerCase();
  for (const [needle, hex] of Object.entries(COLOR_HEX)) {
    if (key === needle || key.includes(needle)) return hex;
  }
  let hash = 0;
  for (const ch of key) hash = (hash * 33 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 42% 48%)`;
}

function quoteColors(names: string[]): QuoteColor[] {
  const seen = new Set<string>();
  const colors: QuoteColor[] = [];
  for (const name of names) {
    const clean = name.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    colors.push({ name: clean, hex: colorHex(clean) });
    if (colors.length >= 16) break;
  }
  return colors;
}

function priceLabel(kind: "Production cost" | "Print price", cents: number, varied: boolean) {
  return `${kind}${varied ? " from" : ""} USD ${usdFromCents(cents)}.`;
}

type ProviderRow = { id: number; title: string; methods: string[] };

function providersFrom(json: unknown): ProviderRow[] {
  const providers: ProviderRow[] = [];
  for (const row of asList(json)) {
    if (!row || typeof row !== "object") continue;
    const id = blueprintId((row as { id?: unknown }).id);
    if (!id) continue;
    const title = typeof (row as { title?: unknown }).title === "string" ? (row as { title: string }).title.trim() : "";
    const methods = Array.isArray((row as { decoration_methods?: unknown }).decoration_methods)
      ? ((row as { decoration_methods: unknown[] }).decoration_methods.map((method) => String(method)))
      : [];
    providers.push({ id, title: title || "Printify", methods });
  }
  return providers;
}

function shippingEntries(json: unknown) {
  const profiles =
    json && typeof json === "object" && Array.isArray((json as { profiles?: unknown }).profiles)
      ? (json as { profiles: unknown[] }).profiles
      : asList(json);
  const found: { code: string; cents: number }[] = [];
  for (const profile of profiles) {
    if (!profile || typeof profile !== "object") continue;
    const row = profile as {
      countries?: unknown;
      first_item?: unknown;
      attributes?: {
        country?: { code?: unknown } | string;
        shippingCost?: { firstItem?: unknown };
      };
    };
    const countries = Array.isArray(row.countries) ? row.countries.map((country) => String(country)) : [];
    const first = money(row.first_item);
    if (countries.length && first) {
      for (const country of countries) found.push({ code: country, cents: first });
      continue;
    }
    const attrs = row.attributes;
    if (!attrs) continue;
    const country = attrs.country;
    const code = typeof country === "string" ? country : country && typeof country === "object" ? String(country.code || "") : "";
    const amount = money(attrs.shippingCost?.firstItem);
    if (code && amount) found.push({ code, cents: amount });
  }
  return found;
}

function countryCode(value: string) {
  return value.trim().toUpperCase().replace(/[\s-]+/g, "_");
}

function countryName(code: string) {
  return COUNTRY_NAMES[code] || code;
}

function joinNames(names: string[]) {
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function shippingLabel(entries: { code: string; cents: number }[]) {
  const byCents = new Map<number, string[]>();
  for (const entry of entries) {
    const code = countryCode(entry.code);
    if (!code) continue;
    const list = byCents.get(entry.cents) || [];
    if (!list.includes(code)) list.push(code);
    byCents.set(entry.cents, list);
  }
  if (!byCents.size) return null;
  const parts: string[] = [];
  for (const [cents, codes] of [...byCents.entries()].sort((a, b) => a[0] - b[0])) {
    const ordered = [...codes].sort((a, b) => {
      const ia = COUNTRY_ORDER.indexOf(a);
      const ib = COUNTRY_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });
    const shown = ordered.slice(0, 5).map(countryName);
    const extra = ordered.length - shown.length;
    const names = extra > 0 ? [...shown, `${extra} more countries`] : shown;
    parts.push(`USD ${usdFromCents(cents)} to ${joinNames(names)}`);
  }
  return `Shipping ${parts.join(". Shipping ")}.`;
}

let catalogCache: { at: number; rows: BlueprintRow[] } | null = null;

async function loadCatalog(token: string, fetchImpl: FetchLike) {
  const custom = fetchImpl !== fetch;
  if (!custom && catalogCache && Date.now() - catalogCache.at < 10 * 60 * 1000) return catalogCache.rows;
  const body = await readBody(`${API}.json`, token, fetchImpl);
  if (!body.json || body.html) return null;
  const rows = asList(body.json).flatMap((row) => {
    const blueprint = blueprintRow(row);
    return blueprint ? [blueprint] : [];
  });
  if (!custom) catalogCache = { at: Date.now(), rows };
  return rows;
}

export async function searchPrintifyBlueprints(
  query: string,
  options?: { token?: string; fetchImpl?: FetchLike },
) {
  const q = query.trim().toLowerCase();
  if (q.length < 2 || q.length > 80) return { products: [] as CatalogHit[], unavailable: false };
  const fetchImpl = options?.fetchImpl ?? fetch;
  const rows = await loadCatalog(usableToken(options?.token), fetchImpl);
  if (!rows) return { products: [] as CatalogHit[], unavailable: true };
  const products = rows
    .filter((row) => `${row.title} ${row.brand} ${row.model}`.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        Number(b.title.toLowerCase().startsWith(q)) - Number(a.title.toLowerCase().startsWith(q)) ||
        a.title.localeCompare(b.title),
    )
    .slice(0, 12)
    .map(({ blueprintId: id, title, brand, model }) => ({ blueprintId: id, title, brand, model }));
  return { products, unavailable: false };
}

/** Match words read from a catalog screenshot to one blueprint. Does not create a product. */
export async function matchPrintifyBlueprint(
  text: string,
  options?: { token?: string; fetchImpl?: FetchLike },
) {
  const trimmed = text.trim();
  if (trimmed.length < 3) return { product: null as CatalogHit | null, unavailable: false };
  const fetchImpl = options?.fetchImpl ?? fetch;
  const rows = await loadCatalog(usableToken(options?.token), fetchImpl);
  if (!rows) return { product: null as CatalogHit | null, unavailable: true };
  return { product: matchCatalogText(trimmed, rows), unavailable: false };
}

export async function readPrintifyQuote(input: {
  blueprintId: number;
  token?: string | null;
  fetchImpl?: FetchLike;
}): Promise<PrintifyQuote> {
  const id = blueprintId(input.blueprintId);
  const fetchImpl = input.fetchImpl ?? fetch;
  const empty: PrintifyQuote = {
    blueprintId: id,
    description: "",
    productionLabel: null,
    printingLabel: null,
    colors: [],
    shippingLabel: null,
    note: MISSING_PRINT_PRICE,
  };
  if (!id) return empty;
  const token = usableToken(input.token);
  const blueprintBody = await readBody(`${API}/${id}.json`, token, fetchImpl);
  const blueprint = blueprintRow(blueprintBody.json);
  const description = plainPrintifyText(blueprint?.description || "");
  if (!token) {
    return {
      blueprintId: id,
      description,
      productionLabel: null,
      printingLabel: null,
      colors: [],
      shippingLabel: null,
      note: blueprintBody.html ? PRINTIFY_PAGE_INSTEAD_OF_DATA : MISSING_PRINTIFY_TOKEN,
    };
  }
  const providerBody = await readBody(`${API}/${id}/print_providers.json`, token, fetchImpl);
  const providers = providersFrom(providerBody.json);
  const dtg = providers.filter((row) => row.methods.some((method) => /dtg/i.test(method)) || /dtg/i.test(row.title));
  const pool = (dtg.length ? dtg : providers).slice(0, 2);
  let html = blueprintBody.html || providerBody.html;
  let best: {
    cents: number;
    varied: boolean;
    printCents: number;
    printVaried: boolean;
    providerId: number;
    colors: string[];
  } | null = null;
  let colorFallback: string[] = [];
  for (const provider of pool) {
    const body = await readBody(`${API}/${id}/print_providers/${provider.id}/variants.json`, token, fetchImpl);
    if (body.html) html = true;
    const variants = asList(body.json).flatMap((row) => {
      const priced = pricedVariant(row);
      return priced ? [priced] : [];
    });
    const colors = variants.flatMap((row) => (row.color ? [row.color] : []));
    if (!colorFallback.length && colors.length) colorFallback = colors;
    const productions = variants.flatMap((row) => (row.production ? [row.production] : []));
    if (!productions.length) continue;
    const cents = Math.min(...productions);
    const prints = variants.flatMap((row) => (row.print ? [row.print] : []));
    const printCents = prints.length ? Math.min(...prints) : cents;
    if (!best || cents < best.cents) {
      best = {
        cents,
        varied: productions.some((cost) => cost !== cents),
        printCents,
        printVaried: prints.length ? prints.some((cost) => cost !== printCents) : productions.some((cost) => cost !== cents),
        providerId: provider.id,
        colors,
      };
    }
  }
  let shipping: { code: string; cents: number }[] = [];
  if (best) {
    const v1 = await readBody(`${API}/${id}/print_providers/${best.providerId}/shipping.json`, token, fetchImpl);
    if (v1.html) html = true;
    shipping = shippingEntries(v1.json);
    if (!shipping.length) {
      const v2 = await readBody(`${API_V2}/${id}/print_providers/${best.providerId}/shipping/standard.json`, token, fetchImpl);
      if (v2.html) html = true;
      shipping = shippingEntries(v2.json);
    }
  }
  const notes: string[] = [];
  if (html && !best && !shipping.length) notes.push(PRINTIFY_PAGE_INSTEAD_OF_DATA);
  else {
    if (!best) notes.push(MISSING_PRINT_PRICE);
    if (!shipping.length) notes.push(MISSING_SHIP_PRICE);
  }
  if (!description) notes.push(MISSING_DESCRIPTION);
  return {
    blueprintId: id,
    description,
    productionLabel: best ? priceLabel("Production cost", best.cents, best.varied) : null,
    printingLabel: best ? priceLabel("Print price", best.printCents, best.printVaried) : null,
    colors: quoteColors(best?.colors.length ? best.colors : colorFallback),
    shippingLabel: shippingLabel(shipping),
    note: notes.length ? notes.join(" ") : null,
  };
}
