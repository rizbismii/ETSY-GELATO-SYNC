import { assertImageBytes } from "@/lib/desk-templates";
import { parseTemplateImageId, readTemplateImage, writeTemplateImage } from "@/lib/template-image";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export async function GET(request: Request) {
  try {
    const id = parseTemplateImageId(new URL(request.url).searchParams.get("id") || "");
    const image = await readTemplateImage(id);
    if (!image) return Response.json({ error: "No product image for this template" }, { status: 404 });
    return new Response(Buffer.from(image.bytes), {
      headers: {
        "Content-Type": TYPES[image.ext] || "application/octet-stream",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const id = parseTemplateImageId(String(form.get("templateId") || ""));
    const file = form.get("file");
    if (!(file instanceof File)) throw new Error("Choose a product image to upload");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = assertImageBytes(bytes);
    await writeTemplateImage(id, bytes, ext);
    return Response.json({
      ok: true,
      id,
      image: `/api/prints/daily/template-image?id=${encodeURIComponent(id)}`,
      scope: "desk",
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
