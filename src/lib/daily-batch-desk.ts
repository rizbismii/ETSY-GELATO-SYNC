import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PreparedDesign } from "@/lib/daily-batch";

const FILE_NAME = /^[a-z0-9]+(?:[-_][a-z0-9]+)*\.json$/;
const IMAGE_NAME = /^[a-z0-9]+(?:[-_][a-z0-9]+)*\.(png|jpe?g|webp)$/;
const DESIGN_ID = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp"] as const;

/** Saved batch files live here. Shop print files under public/catalog stay put. */
export function deskBatchDirectory(root = process.cwd()) {
  return path.join(root, "data", "daily-batch");
}

export function resolveDeskBatchFile(dir: string, id: string) {
  return resolveDeskBatchName(dir, `${id}.json`);
}

export function resolveDeskBatchName(dir: string, name: string) {
  if (!FILE_NAME.test(name) && !IMAGE_NAME.test(name)) throw new Error("Unknown design");
  const root = path.resolve(dir);
  const target = path.resolve(root, name);
  if (path.dirname(target) !== root) throw new Error("Unknown design");
  return target;
}

export async function listDeskBatch(dir: string) {
  let names: string[] = [];
  try {
    names = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return names.filter((name) => FILE_NAME.test(name)).sort();
}

export async function saveDeskBatch(dir: string, rows: PreparedDesign[]) {
  await mkdir(dir, { recursive: true });
  const saved: string[] = [];
  for (const row of rows) {
    const target = resolveDeskBatchFile(dir, row.id);
    const body = {
      id: row.id,
      theme: row.theme,
      themeLabel: row.themeLabel,
      blankId: row.blankId,
      blankName: row.blankName,
      title: row.title,
      prompt: row.prompt,
      phrase: row.phrase,
      collar: row.collar?.file ?? null,
      savedAt: new Date().toISOString(),
    };
    await writeFile(target, `${JSON.stringify(body, null, 2)}\n`);
    saved.push(path.basename(target));
  }
  return saved;
}

export async function readDeskDesignRecord(dir: string, id: string) {
  if (!DESIGN_ID.test(id)) throw new Error("Unknown design");
  try {
    const raw = JSON.parse(await readFile(resolveDeskBatchFile(dir, id), "utf8")) as { prompt?: unknown };
    return { id, prompt: typeof raw.prompt === "string" ? raw.prompt : "" };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function listDeskDesignRecords(dir: string) {
  const files = await listDeskBatch(dir);
  const rows = [];
  for (const file of files) {
    const id = file.replace(/\.json$/, "");
    const record = await readDeskDesignRecord(dir, id);
    const image = await findDeskDesignImage(dir, id);
    rows.push({ id, prompt: record?.prompt || "", hasImage: Boolean(image) });
  }
  return rows;
}

export async function findDeskDesignImage(dir: string, id: string) {
  if (!DESIGN_ID.test(id)) throw new Error("Unknown design");
  for (const ext of IMAGE_EXTS) {
    const target = resolveDeskBatchName(dir, `${id}.${ext}`);
    try {
      const bytes = await readFile(/*turbopackIgnore: true*/ target);
      return { bytes, ext, fileName: `${id}.${ext}` };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
  }
  return null;
}

export async function writeDeskDesignImage(dir: string, id: string, bytes: Uint8Array, ext: string) {
  if (!DESIGN_ID.test(id)) throw new Error("Unknown design");
  if (!IMAGE_EXTS.includes(ext as (typeof IMAGE_EXTS)[number])) throw new Error("Use a PNG, JPEG, or WebP image");
  await mkdir(dir, { recursive: true });
  for (const old of IMAGE_EXTS) {
    if (old === ext) continue;
    await unlink(resolveDeskBatchName(dir, `${id}.${old}`)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  await writeFile(resolveDeskBatchName(dir, `${id}.${ext}`), bytes);
}

/** Removes one design's JSON and images. Files outside this folder stay. */
export async function deleteDeskDesign(dir: string, id: string) {
  if (!DESIGN_ID.test(id)) throw new Error("Unknown design");
  const removed: string[] = [];
  const names = [`${id}.json`, ...IMAGE_EXTS.map((ext) => `${id}.${ext}`)];
  for (const name of names) {
    const target = resolveDeskBatchName(dir, name);
    try {
      await unlink(target);
      removed.push(name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return removed;
}

/** Removes batch JSON and images in this directory only. Other files in the folder stay. */
export async function clearDeskBatch(dir: string) {
  let names: string[] = [];
  try {
    names = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const root = path.resolve(dir);
  const removed: string[] = [];
  for (const name of names) {
    if (!FILE_NAME.test(name) && !IMAGE_NAME.test(name)) continue;
    const target = path.resolve(root, name);
    if (path.dirname(target) !== root) continue;
    await unlink(target);
    removed.push(name);
  }
  return removed.sort();
}
