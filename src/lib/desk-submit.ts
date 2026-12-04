import { prepareDailyBatch, deskDesignTitle } from "@/lib/daily-batch";
import { deskBatchDirectory, findDeskDesignImage } from "@/lib/daily-batch-desk";
import { printRowDesignIds } from "@/lib/print-row-designs";
import { createUnpublishedPrintifyDesign } from "@/lib/printify";

type SubmitRow = {
  id: string;
  title: string;
  themeLabel: string;
  blankId: string;
  prompt: string;
};

/** Send glanced, clean designs to Printify as new unpublished products. */
export async function submitCleanDesigns(rows: SubmitRow[]) {
  if (!rows.length) throw new Error("Glance a design and mark it clean before submitting");
  const known = new Set([...prepareDailyBatch().map((row) => row.id), ...printRowDesignIds()]);
  const missing = rows.filter((row) => !known.has(row.id));
  if (missing.length) throw new Error("Unknown design");
  const dir = deskBatchDirectory();
  const withoutImage = [];
  for (const row of rows) {
    const image = await findDeskDesignImage(dir, row.id);
    if (!image) withoutImage.push(row.title);
  }
  if (withoutImage.length) {
    throw new Error(`Add an image on the desk before submitting: ${withoutImage.join(", ")}`);
  }
  const created: string[] = [];
  const left: string[] = [];
  const errors: string[] = [];
  for (const row of rows) {
    const image = await findDeskDesignImage(dir, row.id);
    if (!image) continue;
    const title = deskDesignTitle(row);
    try {
      const result = await createUnpublishedPrintifyDesign({
        blankKey: row.blankId,
        title,
        description: row.prompt,
        imageBytes: image.bytes,
        imageName: image.fileName,
      });
      if (result.created) created.push(result.title);
      else left.push(result.title);
    } catch (error) {
      errors.push(`${row.title}: ${(error as Error).message}`);
    }
  }
  if (errors.length) {
    throw new Error(
      `${errors.join(" ")} Created: ${created.join(", ") || "none"}. Nothing already on Printify was changed.`,
    );
  }
  return { created, left, scope: "printify-unpublished" as const };
}
