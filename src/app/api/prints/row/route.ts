import { getCredentials } from "@/lib/credentials";
import { submitCleanDesigns } from "@/lib/desk-submit";
import {
  MISSING_IMAGE_KEY,
  editPrintRow,
  generatePrintRow,
  printRowSubmitRows,
  readPrintRowDesk,
} from "@/lib/print-row";
import { editAsksForMockup, parsePrintRowBlank, parsePrintRowTheme } from "@/lib/print-row-designs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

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

export async function GET() {
  const creds = await getCredentials();
  const desk = await readPrintRowDesk();
  return Response.json({ ok: true, openaiKeySet: Boolean(creds.openaiApiKey), ...desk });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: unknown;
      theme?: unknown;
      blankId?: unknown;
      id?: unknown;
      prompt?: unknown;
      reviews?: unknown;
      openaiApiKey?: unknown;
    };
    const action = String(body.action || "");
    const theme = parsePrintRowTheme(String(body.theme || ""));
    const blankId = parsePrintRowBlank(String(body.blankId || "")).id;
    const pasted = typeof body.openaiApiKey === "string" ? body.openaiApiKey.trim() : "";
    if (action === "generate" || action === "edit") {
      const creds = await getCredentials();
      if (!creds.openaiApiKey && !pasted && action === "generate") throw new Error(MISSING_IMAGE_KEY);
      if (action === "edit" && !editAsksForMockup(String(body.prompt || "")) && !creds.openaiApiKey && !pasted) {
        throw new Error(MISSING_IMAGE_KEY);
      }
    }
    if (action === "generate") {
      const result = await generatePrintRow({ theme, blankId, imageKeySet: true, openaiApiKey: pasted });
      return Response.json({ ok: true, ...result });
    }
    if (action === "edit") {
      const creds = await getCredentials();
      const result = await editPrintRow({
        id: String(body.id || ""),
        theme,
        blankId,
        prompt: String(body.prompt || ""),
        imageKeySet: Boolean(creds.openaiApiKey) || Boolean(pasted),
        openaiApiKey: pasted,
      });
      return Response.json({ ok: true, ...result });
    }
    if (action === "submit") {
      const rows = printRowSubmitRows(theme, blankId, reviewsFrom(body.reviews));
      const result = await submitCleanDesigns(rows);
      return Response.json({ ok: true, ...result });
    }
    throw new Error("Choose generate, edit, or submit");
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
