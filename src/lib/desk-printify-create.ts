import { readFile } from "node:fs/promises";
import { pickPrintifyShop } from "./printify-gpsr.ts";
import {
  buildPrintifyProductPayload,
  existingPrintifyProductId,
  FERNORA_PRINTIFY_STARTERS,
  printifyCatalogFile,
  printifyImageFileName,
  type PrintifyStarterSpec,
} from "./printify-products.ts";
import {
  MISSING_DESK_VARIANT,
  blueprintIdForBlank,
  resolveDeskBlank,
  type DeskBlankSpec,
} from "./desk-blank.ts";

export type DeskPrintifyClient = {
  request<T>(path: string, init?: { method?: string; body?: object }): Promise<T>;
};

/**
 * Create one unpublished Printify product for a checked design.
 * A catalog blank the shop does not already sell is included.
 * Products already on Printify are left as they are.
 */
export async function createDeskPrintifyDesign(input: {
  blankKey: string;
  title: string;
  description: string;
  imageBytes: Uint8Array;
  imageName: string;
  spec?: DeskBlankSpec | null;
  client: DeskPrintifyClient;
}) {
  const title = input.title.trim();
  const needle = title.toLowerCase();
  if (!needle.startsWith("desk · ")) throw new Error("Desk products use a Desk title");
  const reserved = new Set(
    FERNORA_PRINTIFY_STARTERS.flatMap((row) => [row.title, ...(row.aliases || [])]).map((row) => row.trim().toLowerCase()),
  );
  if (reserved.has(needle)) throw new Error("That title belongs to a product already sold");
  const starter = FERNORA_PRINTIFY_STARTERS.find((row) => row.key === input.blankKey);
  const description = input.description.slice(0, 2000);
  let spec: PrintifyStarterSpec;
  if (starter) {
    spec = { ...starter, title, description, aliases: [] };
  } else {
    const blank = input.spec ?? (await resolveDeskBlank(blueprintIdForBlank(input.blankKey), (path) => input.client.request(path)));
    if (!blank) throw new Error(MISSING_DESK_VARIANT);
    spec = {
      key: input.blankKey,
      title,
      description,
      tags: [],
      printFile: input.imageName,
      mockupFile: "",
      blueprintId: blank.blueprintId,
      printProviderId: blank.printProviderId,
      variants: [{ id: blank.variantId, price: blank.price, is_enabled: true, is_default: true }],
      positions: [blank.position],
      aliases: [],
    };
  }
  const shops = shopRows(await input.client.request("/shops.json"));
  const shop = pickPrintifyShop(shops);
  if (!shop?.id) throw new Error("No Printify shop on this token");
  const existing = await listShopProducts(input.client, shop.id);
  const already = existingPrintifyProductId(existing, title);
  if (already) return { id: already, title, created: false as const };
  const uploaded = await input.client.request<{ id?: string }>("/uploads/images.json", {
    method: "POST",
    body: {
      file_name: printifyImageFileName(input.imageName, input.imageBytes),
      contents: Buffer.from(input.imageBytes).toString("base64"),
    },
  });
  if (!uploaded.id) throw new Error(`Printify did not return an image id for ${input.imageName}`);
  const imageId = uploaded.id;
  const images: Record<string, string> = {};
  if (starter) {
    Object.assign(images, await starterImages(input.client, spec.positions, imageId));
  } else {
    for (const position of spec.positions) images[position] = imageId;
  }
  const payload = { ...buildPrintifyProductPayload(spec, images), visible: false };
  if (payload.title.trim().toLowerCase() !== needle) throw new Error("Refusing to create a catalog product");
  const created = await input.client.request<{ id?: string; title?: string }>(`/shops/${shop.id}/products.json`, {
    method: "POST",
    body: payload,
  });
  if (!created.id) throw new Error("Printify did not return a product id");
  return { id: created.id, title: created.title || title, created: true as const };
}

/** Starter blanks use the saved spec. Any other selected product needs a blueprint and a variant. */
export async function requireDeskBlank(input: {
  blankKey: string;
  blueprintId?: number;
  selectedId?: string;
  client: DeskPrintifyClient;
}) {
  if (FERNORA_PRINTIFY_STARTERS.some((row) => row.key === input.blankKey)) return null;
  const selected =
    input.selectedId && input.selectedId === input.blankKey
      ? { id: input.selectedId, blueprintId: input.blueprintId }
      : undefined;
  const spec = await resolveDeskBlank(blueprintIdForBlank(input.blankKey, selected), (path) => input.client.request(path));
  if (!spec) throw new Error(MISSING_DESK_VARIANT);
  return spec;
}

function shopRows(json: unknown) {
  if (!Array.isArray(json)) return [];
  return json.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const id = Number((row as { id?: unknown }).id);
    if (!Number.isInteger(id) || id <= 0) return [];
    const title = typeof (row as { title?: unknown }).title === "string" ? (row as { title: string }).title : undefined;
    const sales_channel =
      typeof (row as { sales_channel?: unknown }).sales_channel === "string"
        ? (row as { sales_channel: string }).sales_channel
        : undefined;
    return [{ id, title, sales_channel }];
  });
}

async function listShopProducts(client: DeskPrintifyClient, shopId: number) {
  const products: { id?: string; title?: string }[] = [];
  let page = 1;
  let last = 1;
  while (page <= last && page <= 20) {
    const pack = await client.request(`/shops/${shopId}/products.json?page=${page}&limit=50`);
    const parsed = productPage(pack);
    products.push(...parsed.rows);
    last = parsed.last;
    page += 1;
  }
  return products;
}

function productPage(json: unknown) {
  if (!json || typeof json !== "object") return { rows: [] as { id?: string; title?: string }[], last: 1 };
  const data = (json as { data?: unknown }).data;
  const lastPage = Number((json as { last_page?: unknown }).last_page);
  const rows = Array.isArray(data)
    ? data.flatMap((row) => {
        if (!row || typeof row !== "object") return [];
        const id = (row as { id?: unknown }).id;
        const title = (row as { title?: unknown }).title;
        return [{ id: typeof id === "string" ? id : undefined, title: typeof title === "string" ? title : undefined }];
      })
    : [];
  return { rows, last: Number.isInteger(lastPage) && lastPage > 0 ? lastPage : 1 };
}

/** Sold blanks keep their collar file. Catalog blanks use only the checked design. */
async function starterImages(client: DeskPrintifyClient, positions: string[], designId: string) {
  const images: Record<string, string> = {};
  let neckId = "";
  for (const position of positions) {
    if (position !== "neck") {
      images[position] = designId;
      continue;
    }
    if (!neckId) {
      const bytes = new Uint8Array(await readFile(printifyCatalogFile("print-tee-bloom-neck.png")));
      const neck = await client.request<{ id?: string }>("/uploads/images.json", {
        method: "POST",
        body: {
          file_name: printifyImageFileName("print-tee-bloom-neck.png", bytes),
          contents: Buffer.from(bytes).toString("base64"),
        },
      });
      if (!neck.id) throw new Error("Printify did not return an image id for print-tee-bloom-neck.png");
      neckId = neck.id;
    }
    images[position] = neckId;
  }
  return images;
}
