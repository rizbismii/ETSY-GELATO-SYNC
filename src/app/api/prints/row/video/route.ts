import { makeCardMockupVideo, makePromptMockupVideo, mp4Download, readDeskClip } from "@/lib/mockup-video";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Serves a desk clip. Catalog files are not read or written. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const clip = await readDeskClip(process.cwd(), url.searchParams.get("id") || "");
    if (!clip) return Response.json({ error: "No mockup video for this design yet." }, { status: 404 });
    if (url.searchParams.get("download") === "1") {
      const file = mp4Download(clip);
      if (!file) return Response.json({ error: "No video file for this design yet." }, { status: 404 });
      return new Response(Buffer.from(file.bytes), {
        headers: {
          "Content-Type": file.type,
          "Content-Disposition": `attachment; filename="${file.filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return new Response(Buffer.from(clip.bytes), {
      headers: { "Content-Type": clip.type, "Cache-Control": "no-store" },
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const type = request.headers.get("content-type") || "";
    if (type.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new Error("Add an image for this video.");
      const result = await makePromptMockupVideo({
        prompt: String(form.get("prompt") || ""),
        still: new Uint8Array(await file.arrayBuffer()),
      });
      return Response.json({ ok: true, ...result });
    }
    const body = (await request.json()) as { designId?: unknown; blankId?: unknown };
    const result = await makeCardMockupVideo({
      designId: String(body.designId || ""),
      blankId: String(body.blankId || ""),
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
