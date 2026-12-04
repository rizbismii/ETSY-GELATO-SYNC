import { readFile } from "node:fs/promises";
import { deskBatchDirectory, findDeskDesignImage, resolveDeskBatchName } from "@/lib/daily-batch-desk";
import { printRowDesignIds, printRowMockupName } from "@/lib/print-row-designs";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** Serves a desk PNG for one design. Catalog files are not read or written. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") || "";
    if (!printRowDesignIds().includes(id)) throw new Error("Unknown design");
    const kind = url.searchParams.get("kind") === "mockup" ? "mockup" : "design";
    if (kind === "mockup") {
      const name = printRowMockupName(id, url.searchParams.get("blankId") || "");
      const bytes = await readFile(resolveDeskBatchName(deskBatchDirectory(), name));
      return new Response(Buffer.from(bytes), {
        headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
      });
    }
    const image = await findDeskDesignImage(deskBatchDirectory(), id);
    if (!image) return Response.json({ error: "Generate this design first" }, { status: 404 });
    return new Response(Buffer.from(image.bytes), {
      headers: {
        "Content-Type": TYPES[image.ext] || "application/octet-stream",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    return Response.json(
      { error: missing ? "No mockup for this design yet" : (error as Error).message },
      { status: missing ? 404 : 400 },
    );
  }
}
