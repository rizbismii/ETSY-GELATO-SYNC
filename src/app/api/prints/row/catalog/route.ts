import { NO_CATALOG_MATCH } from "@/lib/catalog-match";
import { DESK_PAGE_INSTEAD_OF_DATA } from "@/lib/desk-json";
import { getCredentials } from "@/lib/credentials";
import { CATALOG_UNAVAILABLE, searchPrintifyBlueprints } from "@/lib/printify-quote";

export const dynamic = "force-dynamic";

/** Read Printify catalog names. Does not create or publish a product. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q") || "";
  try {
    const creds = await getCredentials();
    const result = await searchPrintifyBlueprints(q, { token: creds.printify?.apiToken });
    const note = result.unavailable
      ? CATALOG_UNAVAILABLE
      : q.trim().length >= 2 && result.products.length === 0
        ? NO_CATALOG_MATCH
        : null;
    return Response.json({ ok: true, products: result.products, note });
  } catch {
    return Response.json({ ok: true, products: [], note: DESK_PAGE_INSTEAD_OF_DATA });
  }
}
