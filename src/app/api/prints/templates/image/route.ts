import { embroideryPrintSize, isEmbroideryListing } from "@/lib/print-file";
import { generatePrintTemplate } from "@/lib/print-studio";
import { cleanedPngBytes } from "@/lib/desk-image";
import {
  assertDeskTemplateId,
  assertImageBytes,
  deskTemplateDirectory,
  listDeskTemplateRecords,
  readDeskTemplateImage,
  writeDeskTemplate,
  writeDeskTemplateImage,
} from "@/lib/desk-templates";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export async function GET(request: Request) {
  try {
    const id = assertDeskTemplateId(new URL(request.url).searchParams.get("id") || "");
    const image = await readDeskTemplateImage(deskTemplateDirectory(), id);
    if (!image) return Response.json({ error: "No desk image for this template" }, { status: 404 });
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
    const id = assertDeskTemplateId(String(form.get("id") || ""));
    const mode = String(form.get("mode") || "replace");
    const dir = deskTemplateDirectory();
    const file = form.get("file");
    const uploaded = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : null;
    let bytes = uploaded;
    let ext = bytes ? assertImageBytes(bytes) : null;

    if (mode === "generate") {
      const prompt = String(form.get("prompt") || "");
      const openaiApiKey = String(form.get("openaiApiKey") || "");
      const generated = await generatePrintTemplate({
        prompt,
        reference: uploaded || undefined,
        openaiApiKey,
      });
      bytes = new Uint8Array(generated);
      ext = "png";
      const title = String(form.get("title") || "");
      if (title.trim()) await writeDeskTemplate(dir, { id, title, prompt });
    }

    if (mode === "clean" || (mode === "generate" && isEmbroideryListing(id))) {
      const source = bytes || (await readDeskTemplateImage(dir, id))?.bytes || null;
      if (!source) throw new Error("Add an image on the desk before cleaning it");
      bytes = await cleanedPngBytes(source, embroideryPrintSize(id));
      ext = "png";
    }

    if (!bytes || !ext) throw new Error("Choose an image to upload");
    if (mode === "replace") ext = assertImageBytes(bytes);
    await writeDeskTemplateImage(dir, id, bytes, ext);
    const saved = (await listDeskTemplateRecords(dir)).find((row) => row.id === id);
    return Response.json({
      ok: true,
      id,
      image: `/api/prints/templates/image?id=${encodeURIComponent(id)}`,
      template: saved || null,
      scope: "desk",
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
