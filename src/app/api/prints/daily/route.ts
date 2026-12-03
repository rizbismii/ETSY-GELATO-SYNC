import {
  applyPromptMap,
  applySoldTemplate,
  designsToSave,
  prepareDailyBatch,
  type DailyLettering,
  type DailyTheme,
  type ReviewMark,
} from "@/lib/daily-batch";
import { withCodedDesignTemplates } from "@/lib/design-templates";
import { loadPrintifyDesignTemplates } from "@/lib/design-templates-load";
import {
  clearOldDeskDesigns,
  deleteDeskDesign,
  deskBatchDirectory,
  legacyPublicDeskDirectory,
  listDeskBatch,
  listDeskDesignRecords,
  listDeskMedia,
  saveDeskBatch,
} from "@/lib/daily-batch-desk";

export const dynamic = "force-dynamic";

const THEMES = new Set<DailyTheme>(["christmas", "new-year", "summer", "nature"]);

function letteringFrom(value: unknown): DailyLettering {
  if (!value || typeof value !== "object") return { mode: "none" };
  const row = value as { mode?: unknown; phrases?: unknown };
  if (row.mode !== "words") return { mode: "none" };
  const phrases: Partial<Record<DailyTheme, string>> = {};
  if (row.phrases && typeof row.phrases === "object") {
    for (const [theme, line] of Object.entries(row.phrases as Record<string, unknown>)) {
      if (!THEMES.has(theme as DailyTheme) || typeof line !== "string") continue;
      phrases[theme as DailyTheme] = line;
    }
  }
  return { mode: "words", phrases };
}

function reviewsFrom(value: unknown) {
  const reviews: Record<string, ReviewMark> = {};
  if (!value || typeof value !== "object") return reviews;
  for (const [id, mark] of Object.entries(value as Record<string, unknown>)) {
    if (!mark || typeof mark !== "object") continue;
    const row = mark as { glanced?: unknown; clean?: unknown };
    reviews[id] = { glanced: row.glanced === true, clean: row.clean === true };
  }
  return reviews;
}

async function batchFrom(body: { lettering?: unknown; templateId?: unknown; prompts?: unknown }) {
  let rows = prepareDailyBatch(letteringFrom(body.lettering));
  const templateId = typeof body.templateId === "string" ? body.templateId.trim() : "";
  if (templateId) {
    rows = applySoldTemplate(rows, templateId, withCodedDesignTemplates(await loadPrintifyDesignTemplates()));
  }
  return applyPromptMap(rows, body.prompts);
}

export async function GET() {
  const dir = deskBatchDirectory();
  const legacy = legacyPublicDeskDirectory();
  const files = await listDeskBatch(dir);
  const designs = await listDeskDesignRecords(dir);
  const media = [...(await listDeskMedia(dir)), ...(await listDeskMedia(legacy))];
  for (const name of media) {
    if (!/\.(png|jpe?g|webp)$/i.test(name)) continue;
    const id = (name.split(/[/\\]/).pop() || "").replace(/\.(png|jpe?g|webp)$/i, "");
    const row = designs.find((item) => item.id === id);
    if (row) row.hasImage = true;
  }
  return Response.json({ ok: true, files, designs, media, scope: "desk" });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: unknown;
      lettering?: unknown;
      reviews?: unknown;
      templateId?: unknown;
      prompts?: unknown;
      id?: unknown;
      prompt?: unknown;
    };
    const dir = deskBatchDirectory();
    if (body.action === "clear") {
      const removed = [
        ...(await clearOldDeskDesigns(dir)),
        ...(await clearOldDeskDesigns(legacyPublicDeskDirectory())),
      ];
      return Response.json({ ok: true, removed, scope: "desk" });
    }
    if (body.action === "delete") {
      const id = String(body.id || "");
      const allowed = new Set(prepareDailyBatch().map((row) => row.id));
      if (!allowed.has(id)) throw new Error("Unknown design");
      const removed = [
        ...(await deleteDeskDesign(dir, id)),
        ...(await deleteDeskDesign(legacyPublicDeskDirectory(), id)),
      ];
      return Response.json({ ok: true, removed, scope: "desk" });
    }
    if (body.action === "prompt") {
      const id = String(body.id || "");
      const rows = await batchFrom({ ...body, prompts: { [id]: body.prompt } });
      const row = rows.find((item) => item.id === id);
      if (!row) throw new Error("Unknown design");
      await saveDeskBatch(dir, [row]);
      return Response.json({ ok: true, id, scope: "desk" });
    }
    if (body.action === "push") {
      const clean = designsToSave(await batchFrom(body), reviewsFrom(body.reviews));
      if (!clean.length) throw new Error("Glance a design and mark it clean before pushing");
      const saved = await saveDeskBatch(dir, clean);
      const files = await listDeskBatch(dir);
      return Response.json({ ok: true, saved, files, scope: "desk" });
    }
    throw new Error("Choose push, clear, or delete");
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
