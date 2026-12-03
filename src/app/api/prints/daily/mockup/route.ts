import { readFile } from "node:fs/promises";
import { prepareDailyBatch } from "@/lib/daily-batch";
import { deskBatchDirectory, resolveDeskBatchName } from "@/lib/daily-batch-desk";
import { mockupFileName, runProductMockup } from "@/lib/product-mockup";
import { parseTemplateImageId } from "@/lib/template-image";

export const dynamic = "force-dynamic";

/** Saves one desk mockup PNG. Does not publish the design or the catalog. */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { id?: unknown; templateId?: unknown };
    const plan = await runProductMockup({
      designId: String(body.id || ""),
      templateId: String(body.templateId || ""),
    });
    return Response.json({
      ok: true,
      id: plan.designId,
      file: plan.fileName,
      image: mockupHref(plan.designId, plan.templateId),
      scope: plan.scope,
      publish: false,
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const designId = url.searchParams.get("id") || "";
    const templateId = parseTemplateImageId(url.searchParams.get("templateId") || "");
    if (!prepareDailyBatch().some((row) => row.id === designId)) throw new Error("Unknown design");
    const name = mockupFileName(designId, templateId);
    const bytes = await readFile(resolveDeskBatchName(deskBatchDirectory(), name));
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    return Response.json(
      { error: missing ? "No product mockup for this design yet" : (error as Error).message },
      { status: missing ? 404 : 400 },
    );
  }
}

function mockupHref(designId: string, templateId: string) {
  return `/api/prints/daily/mockup?id=${encodeURIComponent(designId)}&templateId=${encodeURIComponent(templateId)}`;
}
