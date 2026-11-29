import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { CATALOG_ART_PAIRS } from "./print-file.ts";

const ADDED_ID = /^desk-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CATALOG_IDS = new Set<string>(CATALOG_ART_PAIRS.map((row) => row.key));
const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp"] as const;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export type DeskTemplateRecord = {
  id: string;
  title: string;
  prompt: string;
  added: boolean;
  imageExt: string | null;
  updatedAt: string;
};

export function deskTemplateDirectory(root = process.cwd()) {
  return path.join(root, "data", "desk-templates");
}

export function isDeskTemplateId(id: string) {
  return CATALOG_IDS.has(id) || ADDED_ID.test(id);
}

export function assertDeskTemplateId(id: string) {
  if (!isDeskTemplateId(id)) throw new Error("Unknown print template");
  return id;
}

export function slugTemplateId(title: string, taken: ReadonlySet<string>) {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const base = `desk-${slug || "print"}`;
  if (!taken.has(base) && ADDED_ID.test(base)) return base;
  for (let n = 2; n < 100; n += 1) {
    const id = `${base}-${n}`;
    if (!taken.has(id) && ADDED_ID.test(id)) return id;
  }
  throw new Error("Could not name that print template");
}

function resolveInside(dir: string, name: string) {
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*\.(json|png|jpe?g|webp)$/.test(name)) {
    throw new Error("Unknown print template");
  }
  const root = path.resolve(dir);
  const target = path.resolve(root, name);
  if (path.dirname(target) !== root) throw new Error("Unknown print template");
  return target;
}

export function imageExtension(bytes: Uint8Array) {
  if (bytes.byteLength < 12 || bytes.byteLength > MAX_IMAGE_BYTES) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpg";
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export function assertImageBytes(bytes: Uint8Array) {
  const ext = imageExtension(bytes);
  if (!ext) throw new Error("Use a PNG, JPEG, or WebP image under 8 MB");
  return ext;
}

async function readRecord(dir: string, id: string): Promise<DeskTemplateRecord | null> {
  assertDeskTemplateId(id);
  try {
    const raw = JSON.parse(await readFile(resolveInside(dir, `${id}.json`), "utf8")) as {
      title?: unknown;
      prompt?: unknown;
      imageExt?: unknown;
      updatedAt?: unknown;
    };
    const imageExt = IMAGE_EXTS.includes(raw.imageExt as (typeof IMAGE_EXTS)[number])
      ? String(raw.imageExt)
      : null;
    return {
      id,
      title: typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : id,
      prompt: typeof raw.prompt === "string" ? raw.prompt : "",
      added: ADDED_ID.test(id),
      imageExt,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function listDeskTemplateRecords(dir: string) {
  let names: string[] = [];
  try {
    names = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const rows: DeskTemplateRecord[] = [];
  for (const name of names.filter((item) => item.endsWith(".json")).sort()) {
    const id = name.replace(/\.json$/, "");
    if (!isDeskTemplateId(id)) continue;
    const row = await readRecord(dir, id);
    if (row) rows.push(row);
  }
  return rows;
}

export async function writeDeskTemplate(
  dir: string,
  input: { id: string; title: string; prompt: string; imageExt?: string | null },
) {
  const id = assertDeskTemplateId(input.id);
  const title = input.title.trim();
  const prompt = input.prompt.trim();
  if (!title) throw new Error("Add a title for the print template");
  if (prompt.length > 4000) throw new Error("Prompt is too long");
  const current = await readRecord(dir, id);
  const imageExt = input.imageExt === undefined ? current?.imageExt || null : input.imageExt;
  const record: DeskTemplateRecord = {
    id,
    title,
    prompt,
    added: ADDED_ID.test(id),
    imageExt,
    updatedAt: new Date().toISOString(),
  };
  await mkdir(dir, { recursive: true });
  await writeFile(resolveInside(dir, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

export async function writeDeskTemplateImage(dir: string, id: string, bytes: Uint8Array, ext: string) {
  assertDeskTemplateId(id);
  if (!IMAGE_EXTS.includes(ext as (typeof IMAGE_EXTS)[number])) throw new Error("Use a PNG, JPEG, or WebP image");
  await mkdir(dir, { recursive: true });
  for (const old of IMAGE_EXTS) {
    if (old === ext) continue;
    await unlink(resolveInside(dir, `${id}.${old}`)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  await writeFile(resolveInside(dir, `${id}.${ext}`), bytes);
  const current = await readRecord(dir, id);
  await writeDeskTemplate(dir, {
    id,
    title: current?.title || id,
    prompt: current?.prompt || "",
    imageExt: ext,
  });
  return ext;
}

export async function readDeskTemplateImage(dir: string, id: string) {
  assertDeskTemplateId(id);
  const record = await readRecord(dir, id);
  const ext = record?.imageExt;
  if (!ext) return null;
  try {
    const bytes = await readFile(/*turbopackIgnore: true*/ resolveInside(dir, `${id}.${ext}`));
    return { bytes, ext, fileName: `${id}.${ext}` };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Removes this template's desk files only. Catalog files outside the folder stay. */
export async function deleteDeskTemplate(dir: string, id: string) {
  assertDeskTemplateId(id);
  const removed: string[] = [];
  const names = [`${id}.json`, ...IMAGE_EXTS.map((ext) => `${id}.${ext}`)];
  for (const name of names) {
    try {
      await unlink(resolveInside(dir, name));
      removed.push(name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return removed;
}
