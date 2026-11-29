import { apparelColorDesk, printTemplateDesk } from "@/lib/print-templates";
import { getCredentials } from "@/lib/credentials";
import { deskTemplateDirectory, listDeskTemplateRecords } from "@/lib/desk-templates";

export const dynamic = "force-dynamic";

function deskImage(id: string) {
  return `/api/prints/templates/image?id=${encodeURIComponent(id)}`;
}

export async function GET() {
  const creds = await getCredentials();
  const saved = await listDeskTemplateRecords(deskTemplateDirectory());
  const byId = new Map(saved.map((row) => [row.id, row]));
  const catalog = printTemplateDesk().map((row) => {
    const desk = byId.get(row.id);
    return {
      ...row,
      prompt:
        desk?.prompt ||
        (row.id === "live_hoodie_bloom"
          ? "Rainbow embroidered fern with the line Grow with purpose, Bloom with grace and a small gold heart underneath."
          : ""),
      deskImage: desk?.imageExt ? deskImage(row.id) : "",
      added: false,
      catalog: true,
    };
  });
  const added = saved
    .filter((row) => row.added)
    .map((row) => ({
      id: row.id,
      title: row.title,
      print: row.imageExt ? deskImage(row.id) : "",
      mockup: "",
      fileName: row.imageExt ? `${row.id}.${row.imageExt}` : "",
      label: "On this desk",
      prompt: row.prompt,
      deskImage: row.imageExt ? deskImage(row.id) : "",
      added: true,
      catalog: false,
    }));
  return Response.json({
    templates: [...catalog, ...added],
    colors: apparelColorDesk(),
    openaiKeySet: Boolean(creds.openaiApiKey),
  });
}
