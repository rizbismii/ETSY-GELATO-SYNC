/**
 * Read-only Printify catalog prices. This module does not create or publish products.
 * Shipping is priced to New Zealand.
 */

const API = "https://api.printify.com/v1/catalog/blueprints";

export const MISSING_PRINTIFY_TOKEN =
  "Save a Printify token on Connections to show the printing price and the shipping price.";
export const MISSING_PRINT_PRICE = "Printify did not return a printing price for this product.";
export const MISSING_SHIP_PRICE = "Printify did not return a shipping price to New Zealand.";
export const MISSING_DESCRIPTION = "Printify did not return a description for this product.";
export const CATALOG_UNAVAILABLE = "Printify did not return products. The form is still here.";

export type PrintifyQuote = {
  blueprintId: number;
  description: string;
  printingLabel: string | null;
  shippingLabel: string | null;
  note: string | null;
};

export type CatalogHit = {
  blueprintId: number;
  title: string;
  brand: string;
  model: string;
};

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

type BlueprintRow = CatalogHit & { description?: string };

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

async function readJson(url: string, token: string, fetchImpl: FetchLike): Promise<unknown | null> {
  try {
    const response = await fetchImpl(url, { headers: headers(token), signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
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

let catalogCache: { at: number; rows: BlueprintRow[] } | null = null;

async function loadCatalog(token: string, fetchImpl: FetchLike) {
  const custom = fetchImpl !== fetch;
  if (!custom && catalogCache && Date.now() - catalogCache.at < 10 * 60 * 1000) return catalogCache.rows;
  const json = await readJson(`${API}.json`, token, fetchImpl);
  if (!json) return null;
  const rows = asList(json).flatMap((row) => {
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

function variantCents(json: unknown) {
  const costs: number[] = [];
  for (const row of asList(json)) {
    if (!row || typeof row !== "object") continue;
    const cost = (row as { cost?: unknown }).cost;
    if (typeof cost === "number" && Number.isFinite(cost) && cost > 0) costs.push(Math.round(cost));
  }
  return costs;
}

function providersFrom(json: unknown) {
  const providers: { id: number; title: string }[] = [];
  for (const row of asList(json)) {
    if (!row || typeof row !== "object") continue;
    const id = blueprintId((row as { id?: unknown }).id);
    if (!id) continue;
    const title = typeof (row as { title?: unknown }).title === "string" ? (row as { title: string }).title.trim() : "";
    providers.push({ id, title: title || "Printify" });
  }
  return providers;
}

function shippingCents(json: unknown) {
  const profiles = json && typeof json === "object" && Array.isArray((json as { profiles?: unknown }).profiles)
    ? ((json as { profiles: unknown[] }).profiles)
    : asList(json);
  let rest: number | null = null;
  for (const profile of profiles) {
    if (!profile || typeof profile !== "object") continue;
    const row = profile as { countries?: unknown; first_item?: unknown };
    const countries = Array.isArray(row.countries) ? row.countries.map((country) => String(country)) : [];
    const cost = itemCents(row.first_item);
    if (!cost) continue;
    if (countries.some((country) => /^(nz|nzl|new zealand)$/i.test(country.trim()))) return cost;
    if (rest === null && countries.some((country) => /rest|row|international|worldwide/i.test(country))) rest = cost;
  }
  return rest;
}

function itemCents(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return Math.round(value);
  if (value && typeof value === "object" && typeof (value as { cost?: unknown }).cost === "number") {
    const cost = (value as { cost: number }).cost;
    if (Number.isFinite(cost) && cost > 0) return Math.round(cost);
  }
  return null;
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
    printingLabel: null,
    shippingLabel: null,
    note: MISSING_PRINT_PRICE,
  };
  if (!id) return empty;
  const token = usableToken(input.token);
  const blueprint = blueprintRow(await readJson(`${API}/${id}.json`, token, fetchImpl));
  const description = plainPrintifyText(blueprint?.description || "");
  if (!token) {
    return {
      blueprintId: id,
      description,
      printingLabel: null,
      shippingLabel: null,
      note: MISSING_PRINTIFY_TOKEN,
    };
  }
  const providers = providersFrom(await readJson(`${API}/${id}/print_providers.json`, token, fetchImpl));
  const dtg = providers.filter((row) => /dtg/i.test(row.title));
  const pool = (dtg.length ? dtg : providers).slice(0, 4);
  let best: { cents: number; varied: boolean; providerId: number } | null = null;
  for (const provider of pool) {
    const costs = variantCents(
      await readJson(`${API}/${id}/print_providers/${provider.id}/variants.json`, token, fetchImpl),
    );
    if (!costs.length) continue;
    const cents = Math.min(...costs);
    if (!best || cents < best.cents) {
      best = { cents, varied: costs.some((cost) => cost !== cents), providerId: provider.id };
    }
  }
  const shipping = best
    ? shippingCents(await readJson(`${API}/${id}/print_providers/${best.providerId}/shipping.json`, token, fetchImpl))
    : null;
  const notes: string[] = [];
  if (!best) notes.push(MISSING_PRINT_PRICE);
  if (!shipping) notes.push(MISSING_SHIP_PRICE);
  if (!description) notes.push(MISSING_DESCRIPTION);
  return {
    blueprintId: id,
    description,
    printingLabel: best ? `${best.varied ? "Printing from" : "Printing"} USD ${usdFromCents(best.cents)}.` : null,
    shippingLabel: shipping ? `Shipping to New Zealand USD ${usdFromCents(shipping)}.` : null,
    note: notes.length ? notes.join(" ") : null,
  };
}
