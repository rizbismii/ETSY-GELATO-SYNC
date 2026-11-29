import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  assertDeskTemplateId,
  assertImageBytes,
  deleteDeskTemplate,
  slugTemplateId,
  writeDeskTemplate,
  writeDeskTemplateImage,
} from "./desk-templates.ts";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0]);

test("desk template delete removes only files in the desk folder", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-template-"));
  const desk = path.join(root, "desk-templates");
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  await writeFile(path.join(catalog, "print-hoodie-bloom.png"), "keep");
  const id = slugTemplateId("Pohutukawa study", new Set());
  await writeDeskTemplate(desk, { id, title: "Pohutukawa study", prompt: "A red pohutukawa, no letters." });
  await writeDeskTemplateImage(desk, id, png, "png");
  await writeDeskTemplate(desk, { id: "live_hoodie_bloom", title: "Zip hoodie", prompt: "Fern on the chest." });
  assert.throws(() => assertDeskTemplateId("../print-hoodie-bloom"));
  const removed = await deleteDeskTemplate(desk, id);
  assert.deepEqual(removed.sort(), [`${id}.json`, `${id}.png`]);
  assert.equal(existsSync(path.join(catalog, "print-hoodie-bloom.png")), true);
  assert.equal(existsSync(path.join(desk, "live_hoodie_bloom.json")), true);
  const overlay = await deleteDeskTemplate(desk, "live_hoodie_bloom");
  assert.deepEqual(overlay, ["live_hoodie_bloom.json"]);
  assert.equal(existsSync(path.join(catalog, "print-hoodie-bloom.png")), true);
  assert.equal(assertImageBytes(png), "png");
  assert.throws(() => assertImageBytes(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])));
});
