import { prepareDailyBatch, deskDesignTitle } from "./daily-batch.ts";
import { deskBatchDirectory, findDeskDesignImage } from "./daily-batch-desk.ts";
import { MISSING_DESK_VARIANT } from "./desk-blank.ts";
import { createDeskPrintifyDesign, requireDeskBlank, type DeskPrintifyClient } from "./desk-printify-create.ts";
import { printRowDesignIds } from "./print-row-designs.ts";

type SubmitRow = {
  id: string;
  title: string;
  themeLabel: string;
  blankId: string;
  prompt: string;
};

type SubmitOptions = {
  root?: string;
  blankId?: string;
  blueprintId?: number;
  client?: DeskPrintifyClient;
};

async function liveClient() {
  const { deskPrintifyClient } = await import("./printify.ts");
  return deskPrintifyClient();
}

/** Send checked designs to Printify as new unpublished products. One design is enough. */
export async function submitCleanDesigns(rows: SubmitRow[], options?: SubmitOptions) {
  if (!rows.length) throw new Error("Glance a design and mark it clean before submitting");
  const known = new Set([...prepareDailyBatch().map((row) => row.id), ...printRowDesignIds()]);
  const missing = rows.filter((row) => !known.has(row.id));
  if (missing.length) throw new Error("Unknown design");
  const dir = deskBatchDirectory(options?.root);
  const withoutImage = [];
  for (const row of rows) {
    const image = await findDeskDesignImage(dir, row.id);
    if (!image) withoutImage.push(row.title);
  }
  if (withoutImage.length) {
    throw new Error(`Add an image on the desk before submitting: ${withoutImage.join(", ")}`);
  }
  const client = options?.client ?? (await liveClient());
  const specs = new Map<string, Awaited<ReturnType<typeof requireDeskBlank>>>();
  for (const row of rows) {
    if (specs.has(row.blankId)) continue;
    specs.set(
      row.blankId,
      await requireDeskBlank({
        blankKey: row.blankId,
        blueprintId: options?.blueprintId,
        selectedId: options?.blankId,
        client,
      }),
    );
  }
  const created: string[] = [];
  const left: string[] = [];
  const errors: string[] = [];
  for (const row of rows) {
    const image = await findDeskDesignImage(dir, row.id);
    if (!image) continue;
    const title = deskDesignTitle(row);
    try {
      const result = await createDeskPrintifyDesign({
        blankKey: row.blankId,
        title,
        description: row.prompt,
        imageBytes: image.bytes,
        imageName: image.fileName,
        spec: specs.get(row.blankId) ?? null,
        client,
      });
      if (result.created) created.push(result.title);
      else left.push(result.title);
    } catch (error) {
      const message = (error as Error).message;
      if (message === MISSING_DESK_VARIANT && created.length === 0) throw error;
      errors.push(`${row.title}: ${message}`);
    }
  }
  if (errors.length) {
    throw new Error(
      `${errors.join(" ")} Created: ${created.join(", ") || "none"}. Nothing already on Printify was changed.`,
    );
  }
  return { created, left, scope: "printify-unpublished" as const };
}
