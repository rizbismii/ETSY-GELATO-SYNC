import { lstat, mkdir, readFile, readdir, realpath, stat, unlink, writeFile } from "node:fs/promises";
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

/**
 * Older desk copies were written where the page can serve them, not next to the JSON.
 * Clear looks here as well as data/daily-batch. public/catalog is never one of these.
 */
export function legacyPublicDeskDirectory(root = process.cwd()) {
  return path.join(root, "public", "daily-batch");
}

const DESK_MEDIA = /\.(json|png|jpe?g|webp)$/i;

export function isInsideDesk(root: string, target: string) {
  const base = path.resolve(root);
  const file = path.resolve(target);
  const rel = path.relative(base, file);
  if (rel === "") return true;
  return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function isShopCatalogDir(dir: string) {
  const parts = path.resolve(dir).split(path.sep);
  return parts.at(-1) === "catalog" && parts.at(-2) === "public";
}

/** Live shop art lives in public/catalog. A folder of the same name inside the desk is a copy. */
export function isLiveCatalogPath(file: string, deskRoot: string) {
  const resolved = path.resolve(file);
  if (isInsideDesk(deskRoot, resolved)) return false;
  let dir = path.dirname(resolved);
  while (true) {
    if (isShopCatalogDir(dir)) return true;
    const parent = path.dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

function assertDeskNotCatalog(dir: string) {
  let current = path.resolve(dir);
  while (true) {
    if (isShopCatalogDir(current)) throw new Error("Refusing to clear the live catalog");
    const parent = path.dirname(current);
    if (parent === current) return path.resolve(dir);
    current = parent;
  }
}

function mediaBase(name: string) {
  return path.basename(name).replace(/\.(png|jpe?g|webp|json)$/i, "");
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

/** Relative paths of design JSON and images inside this desk folder, including subfolders. */
export async function listDeskMedia(dir: string) {
  const root = path.resolve(dir);
  let realRoot = root;
  try {
    realRoot = await realpath(root);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  if (isShopCatalogDir(realRoot)) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  const inDesk = (target: string) => isInsideDesk(root, target) || isInsideDesk(realRoot, target);
  async function walk(current: string) {
    let realCurrent = current;
    try {
      realCurrent = await realpath(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    if (seen.has(realCurrent) || isShopCatalogDir(realCurrent) || !inDesk(realCurrent)) return;
    seen.add(realCurrent);
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (!isInsideDesk(root, full)) continue;
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (entry.isSymbolicLink()) {
        let linked = "";
        try {
          linked = await realpath(full);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
          throw error;
        }
        const info = await stat(linked);
        if (info.isDirectory()) {
          if (!inDesk(linked) || isShopCatalogDir(linked) || isLiveCatalogPath(linked, realRoot)) continue;
          await walk(full);
          continue;
        }
      }
      if (!entry.isFile() && !entry.isSymbolicLink()) continue;
      if (!DESK_MEDIA.test(entry.name)) continue;
      found.push(path.relative(root, full));
    }
  }
  await walk(root);
  return found.sort((a, b) => a.length - b.length || a.localeCompare(b));
}

export async function findDeskDesignImage(dir: string, id: string) {
  if (!DESIGN_ID.test(id)) throw new Error("Unknown design");
  const wanted = id.toLowerCase();
  for (const relative of await listDeskMedia(dir)) {
    if (!/\.(png|jpe?g|webp)$/i.test(relative)) continue;
    if (mediaBase(relative).toLowerCase() !== wanted) continue;
    const target = path.resolve(dir, relative);
    if (!isInsideDesk(dir, target)) continue;
    let real = target;
    try {
      real = await realpath(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    if (isLiveCatalogPath(real, path.resolve(dir))) continue;
    const bytes = await readFile(/*turbopackIgnore: true*/ target);
    const ext = path.extname(relative).slice(1).toLowerCase().replace("jpeg", "jpg");
    return { bytes, ext, fileName: path.basename(target) };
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
  const removed = new Set<string>();
  const names = [`${id}.json`, ...IMAGE_EXTS.map((ext) => `${id}.${ext}`)];
  for (const name of names) {
    const target = resolveDeskBatchName(dir, name);
    try {
      await unlink(target);
      removed.add(name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  for (const relative of await listDeskMedia(dir)) {
    if (mediaBase(relative).toLowerCase() !== id.toLowerCase()) continue;
    await unlinkDeskEntry(dir, relative, removed);
  }
  return [...removed].sort();
}

async function unlinkDeskEntry(dir: string, relative: string, removed: Set<string>) {
  const root = path.resolve(dir);
  const target = path.resolve(root, relative);
  if (!isInsideDesk(root, target)) return;
  const info = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info) return;
  if (info.isSymbolicLink()) {
    await unlink(target);
    removed.add(relative.split(path.sep).join("/"));
    return;
  }
  let real = target;
  try {
    real = await realpath(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  if (isLiveCatalogPath(real, root)) return;
  await unlink(target);
  removed.add(relative.split(path.sep).join("/"));
}

/**
 * Removes desk design JSON and images in this directory only.
 * Top-level lowercase names were the only matches before, so a copy in
 * images/, catalog/, or public/daily-batch, or a .PNG suffix, stayed on the desk.
 * Live files under public/catalog are not desk copies and are left alone.
 */
export async function clearDeskBatch(dir: string) {
  assertDeskNotCatalog(dir);
  const root = path.resolve(dir);
  let realRoot = root;
  try {
    realRoot = await realpath(root);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  if (isShopCatalogDir(realRoot)) throw new Error("Refusing to clear the live catalog");
  const removed = new Set<string>();
  for (const relative of await listDeskMedia(dir)) {
    await unlinkDeskEntry(dir, relative, removed);
  }
  return [...removed].sort();
}

/** Auckland calendar day, matching the daily batch label. */
export function deskDayKey(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Pacific/Auckland",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function designIdFromRelative(relative: string) {
  const base = path.basename(relative).replace(/\.(png|jpe?g|webp|json)$/i, "");
  if (/-mockup$/i.test(base)) return null;
  if (!DESIGN_ID.test(base)) return null;
  return base.toLowerCase();
}

async function entryDay(dir: string, relative: string) {
  const root = path.resolve(dir);
  const target = path.resolve(root, relative);
  if (!isInsideDesk(root, target)) return null;
  let info;
  try {
    info = await lstat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  if (relative.toLowerCase().endsWith(".json") && info.isFile()) {
    try {
      const raw = JSON.parse(await readFile(target, "utf8")) as { savedAt?: unknown };
      if (typeof raw.savedAt === "string") {
        const parsed = new Date(raw.savedAt);
        if (!Number.isNaN(parsed.getTime())) return deskDayKey(parsed);
      }
    } catch {
      // Fall through to the file time when the JSON has no saved day.
    }
  }
  return deskDayKey(info.mtime);
}

/**
 * Removes desk JSON and images from before today (Auckland).
 * Today's batch stays. This does not run on its own.
 * Live catalog files and template uploads outside this folder stay.
 */
export async function clearOldDeskDesigns(dir: string, now = new Date()) {
  assertDeskNotCatalog(dir);
  const today = deskDayKey(now);
  const media = await listDeskMedia(dir);
  const days = new Map<string, string | null>();
  const protectedIds = new Set<string>();
  for (const relative of media) {
    const day = await entryDay(dir, relative);
    days.set(relative, day);
    const id = designIdFromRelative(relative);
    if (id && day === today) protectedIds.add(id);
  }
  const removed = new Set<string>();
  for (const relative of media) {
    const day = days.get(relative);
    if (!day || day === today) continue;
    const id = designIdFromRelative(relative);
    if (id && protectedIds.has(id)) continue;
    await unlinkDeskEntry(dir, relative, removed);
  }
  return [...removed].sort();
}
