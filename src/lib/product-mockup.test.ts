import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { prepareDailyBatch } from "./daily-batch.ts";
import { writeDeskDesignImage } from "./daily-batch-desk.ts";
import { compositeProductMockup, planProductMockup, runProductMockup } from "./product-mockup.ts";
import { inspectProductPhoto } from "./product-photo.ts";
import {
  catalogProductPhotoUrl,
  isLocalCatalogProductPhoto,
  productMockupHoldReason,
} from "./product-mockup-plan.ts";
import { writeTemplateImage } from "./template-image.ts";

test("product mockup plan refuses without both images and does not publish", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-mockup-"));
  const desk = path.join(root, "data", "daily-batch");
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  const catalogFile = path.join(catalog, "print-tee-bloom.png");
  await writeFile(catalogFile, "keep-catalog");
  const designId = prepareDailyBatch()[0].id;
  const mockup = path.join(desk, `${designId}-own-blank-mockup.png`);

  await assert.rejects(
    () => runProductMockup({ designId, templateId: "own-blank", root }),
    /Add a design image first/,
  );
  assert.equal(existsSync(mockup), false);
  assert.equal(await readFile(catalogFile, "utf8"), "keep-catalog");

  const design = await sharp({
    create: { width: 8, height: 8, channels: 4, background: { r: 20, g: 90, b: 40, alpha: 1 } },
  })
    .png()
    .toBuffer();
  await writeDeskDesignImage(desk, designId, new Uint8Array(design), "png");
  await assert.rejects(
    () => runProductMockup({ designId, templateId: "", root }),
    /Add a template product image first/,
  );
  assert.equal(existsSync(mockup), false);

  const blankOnly = await mkdtemp(path.join(tmpdir(), "fernora-mockup-blank-"));
  const blankPng = await sharp({
    create: { width: 12, height: 12, channels: 3, background: { r: 210, g: 210, b: 210 } },
  })
    .png()
    .toBuffer();
  await writeTemplateImage("own-blank", new Uint8Array(blankPng), "png", blankOnly);
  await assert.rejects(
    () => runProductMockup({ designId, templateId: "own-blank", root: blankOnly }),
    /Add a design image first/,
  );
  assert.equal(existsSync(path.join(blankOnly, "data", "daily-batch", `${designId}-own-blank-mockup.png`)), false);

  await writeTemplateImage("own-blank", new Uint8Array(blankPng), "png", root);
  const plan = await planProductMockup({ designId, templateId: "own-blank", root });
  assert.equal(plan.publish, false);
  assert.equal(plan.scope, "desk");
  assert.equal(plan.fileName, `${designId}-own-blank-mockup.png`);
  assert.equal(existsSync(mockup), false);
  assert.equal(await readFile(catalogFile, "utf8"), "keep-catalog");

  const blank = await sharp({
    create: { width: 40, height: 40, channels: 3, background: { r: 200, g: 200, b: 200 } },
  })
    .png()
    .toBuffer();
  await writeTemplateImage("own-blank", new Uint8Array(blank), "png", root);
  const saved = await runProductMockup({ designId, templateId: "own-blank", root });
  assert.equal(saved.publish, false);
  assert.equal(saved.scope, "desk");
  const output = await readFile(mockup);
  assert.equal(output[0], 0x89);
  assert.equal(output[1], 0x50);
  const raw = await sharp(output).raw().toBuffer({ resolveWithObject: true });
  const x = Math.floor(raw.info.width / 2);
  const y = Math.floor(raw.info.height / 2);
  const index = (y * raw.info.width + x) * raw.info.channels;
  assert.notEqual(raw.data[index], 200);
  assert.equal(await readFile(catalogFile, "utf8"), "keep-catalog");
  assert.equal(existsSync(path.join(root, "public", "daily-batch", saved.fileName)), false);

  const source = readFileSync(new URL("./product-mockup.ts", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/prints/daily/mockup/route.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8");
  const row = readFileSync(new URL("./print-row.ts", import.meta.url), "utf8");
  for (const file of [source, route, row]) {
    assert.match(file, /publish: false/);
    assert.doesNotMatch(file, /from ["']@\/lib\/(printify|etsy|shopify|credentials|desk-credentials|meta-ads)/);
    assert.doesNotMatch(file, /from ["']\.\/(printify|etsy|shopify|credentials|desk-credentials|meta-ads)/);
    assert.doesNotMatch(file, /publish\.json/);
    assert.doesNotMatch(file, /instagram/i);
    assert.doesNotMatch(file, /ffmpeg/i);
    assert.doesNotMatch(file, /public\/catalog/);
    assert.doesNotMatch(file, /submitCleanDesigns/);
    assert.doesNotMatch(file, /syncFernora/);
  }
  assert.match(source, /sharp/);
  assert.match(route, /publish: false/);
  assert.match(row, /compositeProductMockup/);
  assert.match(page, /add a mockup/i);
  assert.doesNotMatch(page, /Add a design image first/);
  assert.doesNotMatch(page, /No desk image yet/);
});

test("product mockup uses a catalog product photo when the template has no desk upload", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-mockup-catalog-"));
  const design = prepareDailyBatch()[0];
  assert.equal(isLocalCatalogProductPhoto(design.mockup), true);
  assert.equal(catalogProductPhotoUrl(design.id, ""), design.mockup);
  assert.equal(catalogProductPhotoUrl(design.id, "live_poster"), "/catalog/catalog-poster.png");
  assert.equal(productMockupHoldReason({ hasDesignImage: false, hasTemplateProductImage: true }), "Add a design image first");
  assert.equal(
    productMockupHoldReason({ hasDesignImage: true, hasTemplateProductImage: false }),
    "Add a template product image first",
  );
  assert.equal(productMockupHoldReason({ hasDesignImage: true, hasTemplateProductImage: true }), null);
  assert.equal(isLocalCatalogProductPhoto("https://images.printify.com/66c436f540af02f3cd0aa5b4"), false);

  const catalogName = path.basename(design.mockup);
  const catalogDir = path.join(root, "public", "catalog");
  await mkdir(catalogDir, { recursive: true });
  const catalogFile = path.join(catalogDir, catalogName);
  const catalogBytes = await sharp({
    create: { width: 40, height: 40, channels: 3, background: { r: 180, g: 180, b: 180 } },
  })
    .png()
    .toBuffer();
  await writeFile(catalogFile, catalogBytes);
  const before = await readFile(catalogFile);

  await assert.rejects(
    () => runProductMockup({ designId: design.id, templateId: "own-blank", root }),
    /Add a design image first/,
  );
  assert.deepEqual(await readFile(catalogFile), before);

  const art = await sharp({
    create: { width: 8, height: 8, channels: 4, background: { r: 20, g: 90, b: 40, alpha: 1 } },
  })
    .png()
    .toBuffer();
  await writeDeskDesignImage(path.join(root, "data", "daily-batch"), design.id, new Uint8Array(art), "png");
  const saved = await runProductMockup({ designId: design.id, templateId: "own-blank", root });
  assert.equal(saved.publish, false);
  assert.equal(saved.scope, "desk");
  const mockup = path.join(root, "data", "daily-batch", saved.fileName);
  const output = await readFile(mockup);
  assert.equal(output[0], 0x89);
  assert.equal(output[1], 0x50);
  const raw = await sharp(output).raw().toBuffer({ resolveWithObject: true });
  const center = (Math.floor(raw.info.height / 2) * raw.info.width + Math.floor(raw.info.width / 2)) * raw.info.channels;
  assert.notEqual(raw.data[center], 180);
  assert.equal(raw.data[0], 180);
  assert.deepEqual(await readFile(catalogFile), before);
  assert.equal(existsSync(path.join(root, "public", "daily-batch", saved.fileName)), false);

  const deskBlank = await sharp({
    create: { width: 40, height: 40, channels: 3, background: { r: 250, g: 250, b: 250 } },
  })
    .png()
    .toBuffer();
  await writeTemplateImage("own-blank", new Uint8Array(deskBlank), "png", root);
  await runProductMockup({ designId: design.id, templateId: "own-blank", root });
  const preferred = await sharp(await readFile(mockup)).raw().toBuffer({ resolveWithObject: true });
  assert.equal(preferred.data[0], 250);
  assert.deepEqual(await readFile(catalogFile), before);
});

test("a clean product photo gets the art on the garment, and a catalog page is still composited", async () => {
  const shirt = await sharp({
    create: { width: 100, height: 140, channels: 3, background: { r: 245, g: 245, b: 245 } },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 50, height: 100, channels: 3, background: { r: 20, g: 40, b: 90 } },
        })
          .png()
          .toBuffer(),
        left: 25,
        top: 20,
      },
    ])
    .png()
    .toBuffer();
  const photo = await inspectProductPhoto(new Uint8Array(shirt));
  assert.equal(photo.kind, "garment");
  assert.ok(photo.box);
  assert.ok(photo.box.left >= 15 && photo.box.left <= 35);
  const art = await sharp({
    create: { width: 12, height: 12, channels: 3, background: { r: 220, g: 10, b: 10 } },
  })
    .png()
    .toBuffer();
  const onGarment = await sharp(await compositeProductMockup(new Uint8Array(shirt), new Uint8Array(art)))
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(onGarment.data[0], 245);
  const centerX = Math.round(photo.box.left + photo.box.width / 2);
  const chestY = Math.round(photo.box.top + photo.box.height * 0.38);
  const chest = (chestY * onGarment.info.width + centerX) * onGarment.info.channels;
  assert.equal(onGarment.data[chest], 220);

  const page = sharp({
    create: { width: 120, height: 90, channels: 3, background: { r: 250, g: 250, b: 250 } },
  });
  const blocks = [];
  for (let index = 0; index < 12; index += 1) {
    blocks.push({
      input: await sharp({
        create: { width: 8, height: 6, channels: 3, background: { r: 20 + index, g: 30, b: 40 } },
      })
        .png()
        .toBuffer(),
      left: 8 + (index % 4) * 28,
      top: 8 + Math.floor(index / 4) * 26,
    });
  }
  const catalog = await page.composite(blocks).png().toBuffer();
  const catalogPhoto = await inspectProductPhoto(new Uint8Array(catalog));
  assert.equal(catalogPhoto.kind, "catalog-page");
  const pasted = await compositeProductMockup(
    new Uint8Array(catalog),
    new Uint8Array(art),
  );
  assert.equal(pasted[0], 0x89);
  const pastedRaw = await sharp(pasted).raw().toBuffer({ resolveWithObject: true });
  assert.equal(pastedRaw.data[0], 250);
});
