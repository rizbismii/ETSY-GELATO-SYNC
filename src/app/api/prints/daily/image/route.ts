import { applySoldTemplate, prepareDailyBatch } from "@/lib/daily-batch";
import { withCodedDesignTemplates } from "@/lib/design-templates";
import { loadPrintifyDesignTemplates } from "@/lib/design-templates-load";
import {
  deleteDeskDesign,
  deskBatchDirectory,
  findDeskDesignImage,
  legacyPublicDeskDirectory,
  writeDeskDesignImage,
} from "@/lib/daily-batch-desk";
import { cleanedPngBytes } from "@/lib/desk-image";
import { assertImageBytes } from "@/lib/desk-templates";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

async function designFrom(id: string, templateId: string) {
  const allowed = new Set(prepareDailyBatch().map((row) => row.id));
  if (!allowed.has(id)) throw new Error("Unknown design");
  let rows = prepareDailyBatch();
  if (templateId) {
    rows = applySoldTemplate(rows, templateId, withCodedDesignTemplates(await loadPrintifyDesignTemplates()));
  }
  const design = rows.find((row) => row.id === id);
  if (!design) throw new Error("Unknown design");
  return design;
}

function cleanSize(blankId: string) {
  if (blankId === "live_tee_bloom") return { width: 3000, height: 1800 };
  if (blankId === "live_hoodie_bloom") return { width: 1200, height: 1200 };
  return undefined;
}

export async function GET(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get("id") || "";
    await designFrom(id, "");
    const image =
      (await findDeskDesignImage(deskBatchDirectory(), id)) ||
      (await findDeskDesignImage(legacyPublicDeskDirectory(), id));
    if (!image) return Response.json({ error: "No desk image for this design" }, { status: 404 });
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
    const id = String(form.get("id") || "");
    const templateId = String(form.get("templateId") || "");
    const mode = String(form.get("mode") || "replace");
    const design = await designFrom(id, templateId);
    const dir = deskBatchDirectory();
    const file = form.get("file");
    let bytes = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : null;
    let ext = bytes ? assertImageBytes(bytes) : null;
    if (mode === "clean") {
      const source =
        bytes ||
        (await findDeskDesignImage(dir, id))?.bytes ||
        (await findDeskDesignImage(legacyPublicDeskDirectory(), id))?.bytes ||
        null;
      if (!source) throw new Error("Add an image on the desk before cleaning it");
      bytes = await cleanedPngBytes(source, cleanSize(design.blankId));
      ext = "png";
    }
    if (mode === "delete") {
      const removed = await deleteDeskDesign(dir, id);
      return Response.json({ ok: true, removed, scope: "desk" });
    }
    if (!bytes || !ext) throw new Error("Choose an image to upload");
    await writeDeskDesignImage(dir, id, bytes, ext);
    return Response.json({
      ok: true,
      id,
      image: `/api/prints/daily/image?id=${encodeURIComponent(id)}`,
      scope: "desk",
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
