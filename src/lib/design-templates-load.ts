import {
  CODED_CATALOG_DESIGN_BLANKS,
  mergePrintifyDesignTemplates,
  type CatalogBlueprint,
  type ShopDesignProduct,
} from "./design-templates.ts";

const API = "https://api.printify.com/v1";

async function fetchCatalogBlueprint(blueprintId: number): Promise<CatalogBlueprint | null> {
  try {
    const response = await fetch(`${API}/catalog/blueprints/${blueprintId}.json`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { id?: unknown; title?: unknown; brand?: unknown; model?: unknown };
    const id = Number(json.id);
    if (id !== blueprintId) return null;
    return {
      id,
      title: typeof json.title === "string" ? json.title : "",
      brand: typeof json.brand === "string" ? json.brand : "",
      model: json.model == null ? "" : String(json.model),
    };
  } catch {
    return null;
  }
}

/** Dropdown rows for this request. The catalog read does not need a token. Shop products do. */
export async function loadPrintifyDesignTemplates() {
  const blueprints: CatalogBlueprint[] = [];
  for (const blank of CODED_CATALOG_DESIGN_BLANKS) {
    const row = await fetchCatalogBlueprint(blank.blueprintId);
    if (row) blueprints.push(row);
  }
  let shopProducts: ShopDesignProduct[] = [];
  try {
    const { listShopDesignProducts } = await import("./printify.ts");
    shopProducts = await listShopDesignProducts();
  } catch {
    shopProducts = [];
  }
  return mergePrintifyDesignTemplates({ blueprints, shopProducts });
}
