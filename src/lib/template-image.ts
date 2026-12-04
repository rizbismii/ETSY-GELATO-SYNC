import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDesignTemplateId } from "./design-templates.ts";

const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp"] as const;

/** Product images chosen on the Printify template control. Not shop catalog files. */
export function templateImageDirectory(root = process.cwd()) {
  return path.join(root, "data", "template-images");
}

export function parseTemplateImageId(value: string) {
  const id = value.trim() || "own-blank";
  if (id === "own-blank") return id;
  if (!isDesignTemplateId(id)) throw new Error("Choose a Printify product template the shop already sells");
  return id;
}

function imagePath(dir: string, id: string, ext: string) {
  const root = path.resolve(dir);
  const target = path.resolve(root, `${id}.${ext}`);
  if (path.dirname(target) !== root) throw new Error("Unknown template");
  return target;
}

export async function readTemplateImage(id: string, root = process.cwd()) {
  const key = parseTemplateImageId(id);
  const dir = templateImageDirectory(root);
  for (const ext of IMAGE_EXTS) {
    try {
      const bytes = await readFile(/*turbopackIgnore: true*/ imagePath(dir, key, ext));
      return { bytes, ext, fileName: `${key}.${ext}` };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
  }
  return null;
}

export async function writeTemplateImage(id: string, bytes: Uint8Array, ext: string, root = process.cwd()) {
  const key = parseTemplateImageId(id);
  if (!IMAGE_EXTS.includes(ext as (typeof IMAGE_EXTS)[number])) throw new Error("Use a PNG, JPEG, or WebP image");
  const dir = templateImageDirectory(root);
  await mkdir(dir, { recursive: true });
  for (const old of IMAGE_EXTS) {
    if (old === ext) continue;
    await unlink(imagePath(dir, key, old)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  await writeFile(imagePath(dir, key, ext), bytes);
  return { id: key, ext };
}

export async function deleteTemplateImage(id: string, root = process.cwd()) {
  const key = parseTemplateImageId(id);
  const dir = templateImageDirectory(root);
  for (const ext of IMAGE_EXTS) {
    await unlink(imagePath(dir, key, ext)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
