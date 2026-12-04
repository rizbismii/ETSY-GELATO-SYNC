import { catalogLabel, NO_CATALOG_MATCH, resolveUploadedProduct, type CatalogHit } from "@/lib/catalog-match";
import { readCatalogImageText } from "@/lib/catalog-page-text";
import { DESK_PAGE_INSTEAD_OF_DATA } from "@/lib/desk-json";
import { assertImageBytes } from "@/lib/desk-templates";
import { deskProductFromCatalog, saveDeskProduct } from "@/lib/desk-product";
import { getCredentials } from "@/lib/credentials";
import { inspectProductPhoto } from "@/lib/product-photo";
import { CATALOG_UNAVAILABLE, matchPrintifyBlueprint } from "@/lib/printify-quote";
import { writeTemplateImage } from "@/lib/template-image";

export const dynamic = "force-dynamic";

function pickedFromForm(form: FormData): CatalogHit | null {
  const blueprintId = Number(form.get("blueprintId"));
  const title = String(form.get("title") || "").trim();
  const brand = String(form.get("brand") || "").trim();
  const model = String(form.get("model") || "").trim();
  if (!Number.isInteger(blueprintId) || blueprintId <= 0 || blueprintId > 1_000_000 || !title) return null;
  return { blueprintId, title: title.slice(0, 140), brand: brand.slice(0, 40), model: model.slice(0, 40) };
}

function publicError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (!message || message.trimStart().startsWith("<") || message.includes("<!DOCTYPE")) return DESK_PAGE_INSTEAD_OF_DATA;
  return message.slice(0, 240);
}

/** Save one product photo on the desk. A catalog screenshot is matched to a Printify blueprint. */
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Choose a product image to upload");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = assertImageBytes(bytes);
    let catalogPage = false;
    try {
      catalogPage = (await inspectProductPhoto(bytes)).kind === "catalog-page";
    } catch {
      catalogPage = false;
    }
    const creds = await getCredentials();
    const text = await readCatalogImageText(bytes);
    const matched = await matchPrintifyBlueprint(text, { token: creds.printify?.apiToken });
    const decision = matched.product
      ? { hit: matched.product, reason: "match" as const }
      : resolveUploadedProduct({
          text,
          products: [],
          unavailable: matched.unavailable,
          picked: pickedFromForm(form),
        });
    if (!decision.hit) {
      const note = decision.reason === "unavailable" ? CATALOG_UNAVAILABLE : NO_CATALOG_MATCH;
      return Response.json({ ok: false, error: note, catalogPage }, { status: 400 });
    }
    const product = deskProductFromCatalog(decision.hit);
    await writeTemplateImage(product.id, bytes, ext);
    await saveDeskProduct(product);
    return Response.json({
      ok: true,
      product,
      catalog: decision.hit,
      label: catalogLabel(decision.hit),
      catalogPage,
      image: `/api/prints/daily/template-image?id=${encodeURIComponent(product.id)}`,
      scope: "desk",
    });
  } catch (error) {
    return Response.json({ error: publicError(error) }, { status: 400 });
  }
}
