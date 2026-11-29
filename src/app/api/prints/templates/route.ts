import {
  deleteDeskTemplate,
  deskTemplateDirectory,
  listDeskTemplateRecords,
  slugTemplateId,
  writeDeskTemplate,
} from "@/lib/desk-templates";

export const dynamic = "force-dynamic";

export async function GET() {
  const records = await listDeskTemplateRecords(deskTemplateDirectory());
  return Response.json({ ok: true, templates: records, scope: "desk" });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: unknown;
      id?: unknown;
      title?: unknown;
      prompt?: unknown;
    };
    const dir = deskTemplateDirectory();
    const action = String(body.action || "");
    if (action === "delete") {
      const id = String(body.id || "");
      const removed = await deleteDeskTemplate(dir, id);
      return Response.json({ ok: true, removed, scope: "desk" });
    }
    const title = String(body.title || "");
    const prompt = String(body.prompt || "");
    if (action === "add") {
      const taken = new Set((await listDeskTemplateRecords(dir)).map((row) => row.id));
      const id = slugTemplateId(title, taken);
      const record = await writeDeskTemplate(dir, { id, title, prompt });
      return Response.json({ ok: true, template: record, scope: "desk" });
    }
    if (action === "save") {
      const record = await writeDeskTemplate(dir, { id: String(body.id || ""), title, prompt });
      return Response.json({ ok: true, template: record, scope: "desk" });
    }
    throw new Error("Choose save, add, or delete");
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
