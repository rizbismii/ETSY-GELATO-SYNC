import { imageEditPrompt, type ImageEditMode } from "@/lib/image-edit";
import { generatePrintTemplate } from "@/lib/print-studio";
import { parseTemplateImageId, readTemplateImage, writeTemplateImage } from "@/lib/template-image";

export const dynamic = "force-dynamic";

/** Edits the desk product image. Does not submit anything to Printify. */
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const id = parseTemplateImageId(String(form.get("templateId") || ""));
    const mode: ImageEditMode = String(form.get("mode") || "") === "words" ? "words" : "none";
    const prompt = imageEditPrompt(String(form.get("description") || ""), mode);
    const current = await readTemplateImage(id);
    if (!current) throw new Error("Add a product image for this template first");
    const edited = await generatePrintTemplate({ prompt, reference: current.bytes });
    await writeTemplateImage(id, new Uint8Array(edited), "png");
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
