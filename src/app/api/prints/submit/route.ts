import { applyPromptMap, applySoldTemplate, designsToSave, prepareDailyBatch } from "@/lib/daily-batch";
import { withCodedDesignTemplates } from "@/lib/design-templates";
import { loadPrintifyDesignTemplates } from "@/lib/design-templates-load";
import { submitCleanDesigns } from "@/lib/desk-submit";

export const dynamic = "force-dynamic";

const THEMES = new Set(["christmas", "new-year", "summer", "nature"]);

function letteringFrom(value: unknown) {
  if (!value || typeof value !== "object") return { mode: "none" as const };
  const row = value as { mode?: unknown; phrases?: unknown };
  if (row.mode !== "words") return { mode: "none" as const };
  const phrases: Partial<Record<"christmas" | "new-year" | "summer" | "nature", string>> = {};
  if (row.phrases && typeof row.phrases === "object") {
    for (const [theme, line] of Object.entries(row.phrases as Record<string, unknown>)) {
      if (!THEMES.has(theme) || typeof line !== "string") continue;
      phrases[theme as "christmas" | "new-year" | "summer" | "nature"] = line;
    }
  }
  return { mode: "words" as const, phrases };
}

function reviewsFrom(value: unknown) {
  const reviews: Record<string, { glanced: boolean; clean: boolean }> = {};
  if (!value || typeof value !== "object") return reviews;
  for (const [id, mark] of Object.entries(value as Record<string, unknown>)) {
    if (!mark || typeof mark !== "object") continue;
    const row = mark as { glanced?: unknown; clean?: unknown };
    reviews[id] = { glanced: row.glanced === true, clean: row.clean === true };
  }
  return reviews;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      lettering?: unknown;
      reviews?: unknown;
      templateId?: unknown;
      prompts?: unknown;
    };
    let rows = prepareDailyBatch(letteringFrom(body.lettering));
    const templateId = typeof body.templateId === "string" ? body.templateId.trim() : "";
    if (templateId) {
      rows = applySoldTemplate(rows, templateId, withCodedDesignTemplates(await loadPrintifyDesignTemplates()));
    }
    rows = applyPromptMap(rows, body.prompts);
    const clean = designsToSave(rows, reviewsFrom(body.reviews));
    const result = await submitCleanDesigns(clean);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
