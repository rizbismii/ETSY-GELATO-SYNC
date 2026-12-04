import { getCredentials, patchCredentials } from "@/lib/credentials";
import { DESK_PAGE_INSTEAD_OF_DATA } from "@/lib/desk-json";
import { readDeskProduct } from "@/lib/desk-product";
import { submitCleanDesigns } from "@/lib/desk-submit";
import {
  MISSING_IMAGE_KEY,
  editPrintRow,
  generatePrintRow,
  printRowCheckedRows,
  readPrintRowDesk,
} from "@/lib/print-row";
import { editAsksForMockup, parsePrintRowBlank, parsePrintRowTheme, parsePrintRowWords } from "@/lib/print-row-designs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function checkedFrom(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length < 80).slice(0, 16);
}

export async function GET() {
  try {
    const creds = await getCredentials();
    const desk = await readPrintRowDesk();
    return Response.json({ ok: true, pollinationsKeySet: Boolean(creds.pollinationsApiKey), ...desk });
  } catch {
    return Response.json(
      { ok: false, error: DESK_PAGE_INSTEAD_OF_DATA, pollinationsKeySet: false, images: {}, mockups: {}, productImages: {} },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: unknown;
      theme?: unknown;
      blankId?: unknown;
      id?: unknown;
      prompt?: unknown;
      checked?: unknown;
      words?: unknown;
      pollinationsApiKey?: unknown;
    };
    const action = String(body.action || "");
    const theme = parsePrintRowTheme(String(body.theme || ""));
    const words = parsePrintRowWords(body.words);
    const blankId = parsePrintRowBlank(String(body.blankId || "")).id;
    const pasted = typeof body.pollinationsApiKey === "string" ? body.pollinationsApiKey.trim() : "";
    const needsImage = action === "generate" || (action === "edit" && !editAsksForMockup(String(body.prompt || "")));
    let pollinationsApiKey = "";
    if (needsImage || pasted) {
      const creds = await getCredentials();
      pollinationsApiKey = pasted || creds.pollinationsApiKey?.trim() || "";
      if (needsImage && !pollinationsApiKey) throw new Error(MISSING_IMAGE_KEY);
      if (pasted) await patchCredentials({ pollinationsApiKey: pasted });
    }
    if (action === "generate") {
      const result = await generatePrintRow({ theme, blankId, words, imageKeySet: true, pollinationsApiKey });
      return Response.json({ ok: true, ...result });
    }
    if (action === "edit") {
      const result = await editPrintRow({
        id: String(body.id || ""),
        theme,
        blankId,
        prompt: String(body.prompt || ""),
        imageKeySet: Boolean(pollinationsApiKey),
        pollinationsApiKey,
      });
      return Response.json({ ok: true, ...result });
    }
    if (action === "submit") {
      const product = await readDeskProduct();
      const rows = printRowCheckedRows(theme, blankId, checkedFrom(body.checked), words, product);
      if (!rows.length) throw new Error("Check a design before submitting");
      const result = await submitCleanDesigns(rows);
      return Response.json({ ok: true, ...result });
    }
    throw new Error("Choose generate, edit, or submit");
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
