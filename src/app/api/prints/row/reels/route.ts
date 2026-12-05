import { getCredentials } from "@/lib/credentials";
import { prepareDesignReel } from "@/lib/mockup-reels";
import { parsePrintRowBlank, PRINT_ROW_SEASONS, printRowDesignIds, printRowDesigns } from "@/lib/print-row-designs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function captionFor(designId: string, blankId: string) {
  for (const theme of PRINT_ROW_SEASONS) {
    const row = printRowDesigns(theme, blankId).find((item) => item.id === designId);
    if (row) return row.title;
  }
  return "Fernora desk mockup";
}

/** Posts one desk video to Facebook and Instagram. Nothing here runs until the card button is pressed. */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { designId?: unknown; blankId?: unknown };
    const designId = String(body.designId || "");
    if (!printRowDesignIds().includes(designId)) throw new Error("Unknown design");
    const blankId = parsePrintRowBlank(String(body.blankId || "")).id;
    const creds = await getCredentials();
    const result = await prepareDesignReel({
      designId,
      blankId,
      token: creds.meta?.accessToken || "",
      pageId: creds.meta?.pageId || "",
      instagramUserId: creds.meta?.instagramUserId || "",
      caption: captionFor(designId, blankId),
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
