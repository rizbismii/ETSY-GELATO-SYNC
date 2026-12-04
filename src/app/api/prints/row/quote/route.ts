import { getCredentials } from "@/lib/credentials";
import { DESK_PAGE_INSTEAD_OF_DATA } from "@/lib/desk-json";
import { readDeskProduct } from "@/lib/desk-product";
import { readPrintifyQuote } from "@/lib/printify-quote";

export const dynamic = "force-dynamic";

const emptyQuote = {
  ok: true,
  description: "",
  productionLabel: null,
  printingLabel: null,
  colors: [] as { name: string; hex: string }[],
  shippingLabel: null,
};

/** Read production cost, print price, colours, and international shipping. Does not publish. */
export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get("id") || "";
    const product = await readDeskProduct();
    if (!product || product.id !== id) {
      return Response.json({
        ...emptyQuote,
        note: "Add a product image to show its Printify price.",
      });
    }
    const creds = await getCredentials();
    const quote = await readPrintifyQuote({ blueprintId: product.blueprintId, token: creds.printify?.apiToken });
    return Response.json({ ok: true, ...quote });
  } catch {
    return Response.json({ ...emptyQuote, note: DESK_PAGE_INSTEAD_OF_DATA });
  }
}
