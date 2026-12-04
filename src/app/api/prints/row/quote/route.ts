import { getCredentials } from "@/lib/credentials";
import { readDeskProduct } from "@/lib/desk-product";
import { readPrintifyQuote } from "@/lib/printify-quote";

export const dynamic = "force-dynamic";

/** Read the printing price, New Zealand shipping, and the Printify description. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") || "";
  const product = await readDeskProduct();
  if (!product || product.id !== id) {
    return Response.json({
      ok: true,
      description: "",
      printingLabel: null,
      shippingLabel: null,
      note: "Add a product image to show its Printify price.",
    });
  }
  try {
    const creds = await getCredentials();
    const quote = await readPrintifyQuote({ blueprintId: product.blueprintId, token: creds.printify?.apiToken });
    return Response.json({ ok: true, ...quote });
  } catch {
    return Response.json({
      ok: true,
      description: "",
      printingLabel: null,
      shippingLabel: null,
      note: "Printify did not return a printing price for this product.",
    });
  }
}
