import { assertImageBytes } from "@/lib/desk-templates";
import { deskProductFromCatalog, saveDeskProduct } from "@/lib/desk-product";
import { inspectProductPhoto } from "@/lib/product-photo";
import { writeTemplateImage } from "@/lib/template-image";

export const dynamic = "force-dynamic";

/** Save one product photo on the desk and make that product the only dropdown entry. */
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const blueprintId = Number(form.get("blueprintId"));
    const product = deskProductFromCatalog({
      blueprintId,
      title: String(form.get("title") || ""),
      brand: String(form.get("brand") || ""),
      model: String(form.get("model") || ""),
    });
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Choose a product image to upload");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = assertImageBytes(bytes);
    await writeTemplateImage(product.id, bytes, ext);
    await saveDeskProduct(product);
    let catalogPage = false;
    try {
      catalogPage = (await inspectProductPhoto(bytes)).kind === "catalog-page";
    } catch {
      catalogPage = false;
    }
    return Response.json({
      ok: true,
      product,
      catalogPage,
      image: `/api/prints/daily/template-image?id=${encodeURIComponent(product.id)}`,
      scope: "desk",
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
