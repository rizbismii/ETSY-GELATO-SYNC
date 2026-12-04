import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { writeDeskDesignImage } from "./daily-batch-desk.ts";
import {
  editPrintRow,
  generatePrintRow,
  printRowCheckedRows,
  printRowDeskTitle,
  resetOlderDeskDesigns,
  resizeDeskPng,
} from "./print-row.ts";
import {
  MISSING_IMAGE_KEY,
  CLEAN_PRODUCT_PHOTO_NOTE,
  PRINT_ROW_SEASONS,
  blankColorSwatches,
  editAsksForMockup,
  printRowDesignIds,
  printRowDesigns,
  printRowMockupName,
} from "./print-row-designs.ts";
import { catalogLabel, resolveUploadedProduct } from "./catalog-match.ts";
import { DESK_PAGE_INSTEAD_OF_DATA, parseDeskJson } from "./desk-json.ts";
import { deskProductFromCatalog, readDeskProduct, saveDeskProduct } from "./desk-product.ts";
import { readTemplateImage, writeTemplateImage } from "./template-image.ts";

const png = async (width: number, height: number, red: number) =>
  new Uint8Array(
    await sharp({
      create: { width, height, channels: 3, background: { r: red, g: 40, b: 50 } },
    })
      .png()
      .toBuffer(),
  );

test("each season is 16 different designs and tees keep the collar", () => {
  assert.deepEqual([...PRINT_ROW_SEASONS], ["christmas", "new-year", "easter", "summer", "autumn", "winter", "nature"]);
  const ids = printRowDesignIds();
  assert.equal(ids.length, 112);
  assert.equal(new Set(ids).size, 112);
  for (const theme of PRINT_ROW_SEASONS) {
    const tees = printRowDesigns(theme, "live_tee_bloom");
    const posters = printRowDesigns(theme, "live_poster");
    assert.equal(tees.length, 16);
    assert.equal(new Set(tees.map((row) => row.prompt)).size, 16);
    assert.equal(tees.filter((row) => row.collar).length, 16);
    assert.match(tees[0].prompt, /collar print carries the brand logo/);
    assert.match(tees[0].prompt, /No words, no letters/);
    assert.equal(posters.filter((row) => row.collar).length, 0);
    assert.doesNotMatch(posters[0].prompt, /collar/i);
    for (const row of tees) {
      assert.match(printRowDeskTitle(row), /^Desk · /);
      assert.match(row.id, /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/);
    }
  }
  const voiced = printRowDesigns("christmas", "live_tee_bloom", { words: "words" });
  assert.match(voiced[0].prompt, /Merry Christmas/);
  assert.doesNotMatch(voiced[0].prompt, /No words, no letters/);
  assert.equal(blankColorSwatches("live_tee_bloom").length, 5);
  assert.equal(blankColorSwatches("live_hoodie_bloom").length, 8);
  assert.equal(blankColorSwatches("live_poster").length, 0);
  assert.equal(blankColorSwatches("live_tee_bloom").some((row) => row.name === "Navy" && row.hex), true);
  assert.equal(editAsksForMockup("Please add a mockup"), true);
  assert.equal(editAsksForMockup("add a mock-up on the shirt"), true);
  assert.equal(editAsksForMockup("Make the fern larger"), false);
  const christmas = printRowDesigns("christmas", "live_tee_bloom");
  const checked = printRowCheckedRows("christmas", "live_tee_bloom", [christmas[0].id]);
  assert.equal(checked.length, 1);
  assert.equal(checked[0].collar?.label, "Fernora brand logo");
  assert.equal(printRowCheckedRows("christmas", "live_tee_bloom", []).length, 0);
  assert.equal(printRowCheckedRows("christmas", "live_tee_bloom", [christmas[3].id, "not-a-design"]).length, 1);
});

test("sharp resizes a png and does not draw one", async () => {
  const out = await resizeDeskPng(await png(2000, 1000, 12));
  const meta = await sharp(out).metadata();
  assert.equal(meta.format, "png");
  assert.equal(meta.width, 1024);
  assert.equal(meta.height, 512);
  const source = readFileSync(new URL("./print-row.ts", import.meta.url), "utf8");
  assert.match(source, /sharp\(/);
  assert.match(source, /compositeProductMockup/);
  assert.match(source, /pollinations-image/);
  assert.doesNotMatch(source, /api\.openai\.com|gpt-image|generatePrintTemplate/);
  assert.doesNotMatch(source, /ffmpeg|mp4|webm|createVideo/i);
  assert.doesNotMatch(source, /from ["']\.\/printify/);
  assert.doesNotMatch(source, /from ["']@\/lib\/(printify|etsy|shopify)/);
});

test("generate saves 16 desk pngs from the image model and leaves the catalog", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-row-"));
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  const catalogFile = path.join(catalog, "print-tee-bloom.png");
  await writeFile(catalogFile, "keep-catalog");
  const blank = await png(8, 8, 9);
  await writeTemplateImage("live_tee_bloom", blank, "png", root);
  const prompts: string[] = [];
  const result = await generatePrintRow({
    theme: "nature",
    blankId: "live_tee_bloom",
    root,
    draw: async (prompt, reference) => {
      prompts.push(prompt);
      assert.equal(reference, undefined);
      return png(8, 8, 80);
    },
  });
  assert.equal(result.publish, false);
  assert.equal(result.scope, "desk");
  assert.equal(result.saved.length, 16);
  assert.equal(new Set(prompts).size, 16);
  assert.equal(await readFile(catalogFile, "utf8"), "keep-catalog");
  assert.equal(existsSync(path.join(root, "public", "daily-batch")), false);
  const saved = path.join(root, "data", "daily-batch", `${result.saved[0]}.png`);
  const meta = await sharp(await readFile(saved)).metadata();
  assert.equal(meta.width, 1024);
  assert.equal(meta.format, "png");
  const mockup = await sharp(
    await readFile(path.join(root, "data", "daily-batch", printRowMockupName(result.saved[0], "live_tee_bloom"))),
  )
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(mockup.info.width, 8);
  assert.equal(mockup.data[0], 9);
  const center = (4 * mockup.info.width + 4) * mockup.info.channels;
  assert.equal(mockup.data[center], 80);
});

test("a missing image key is plain text and does not write a design", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-key-"));
  await writeTemplateImage("live_hoodie_bloom", await png(8, 8, 3), "png", root);
  await assert.rejects(
    () => generatePrintRow({ theme: "christmas", blankId: "live_hoodie_bloom", root, imageKeySet: false }),
    new RegExp(MISSING_IMAGE_KEY),
  );
  assert.equal(existsSync(path.join(root, "data", "daily-batch")), false);
  assert.equal(MISSING_IMAGE_KEY, "Save a Pollinations key on this page to generate the 16 designs");
  const page = readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8");
  const server = readFileSync(new URL("../app/prints/page.tsx", import.meta.url), "utf8");
  assert.match(page, /MISSING_IMAGE_KEY/);
  assert.match(page, /CLEAN_PRODUCT_PHOTO_NOTE/);
  assert.equal(CLEAN_PRODUCT_PHOTO_NOTE, "A clean product photo gives a true mockup.");
  assert.match(page, /No words/);
  assert.match(page, /type="checkbox"/);
  assert.match(page, /Pollinations key/);
  assert.match(page, /<form/);
  assert.doesNotMatch(page, /Image key/);
  assert.doesNotMatch(page, /openai/i);
  assert.doesNotMatch(server, /openai/i);
  assert.doesNotMatch(page, /if \(!keySet\) return/);
  assert.doesNotMatch(page, /if \(!pollinationsKeySet\) return/);
});

test("an edit prompt changes the design or composites a mockup on the desk", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-edit-"));
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  await writeFile(path.join(catalog, "catalog-tee-bloom.jpg"), "keep-catalog");
  const designId = printRowDesigns("christmas", "live_tee_bloom")[0].id;
  await writeTemplateImage("live_tee_bloom", await png(40, 40, 200), "png", root);
  await writeDeskDesignImage(path.join(root, "data", "daily-batch"), designId, await png(8, 8, 20), "png");
  const mockup = await editPrintRow({
    id: designId,
    theme: "christmas",
    blankId: "live_tee_bloom",
    prompt: "add a mockup",
    root,
    imageKeySet: false,
  });
  assert.equal(mockup.publish, false);
  assert.equal(mockup.kind, "mockup");
  assert.equal(existsSync(path.join(root, "data", "daily-batch", mockup.file)), true);
  assert.equal(existsSync(path.join(root, "public", "daily-batch", mockup.file)), false);
  assert.equal(await readFile(path.join(catalog, "catalog-tee-bloom.jpg"), "utf8"), "keep-catalog");
  let seen = "";
  const product = await png(40, 40, 200);
  const edited = await editPrintRow({
    id: designId,
    theme: "christmas",
    blankId: "live_tee_bloom",
    prompt: "  Larger fern, more cream.  ",
    root,
    draw: async (prompt, reference) => {
      seen = prompt;
      assert.ok(reference);
      assert.notEqual(reference.byteLength, product.byteLength);
      return png(6, 6, 70);
    },
  });
  assert.equal(edited.kind, "design");
  assert.equal(edited.publish, false);
  assert.equal(seen, "Larger fern, more cream.");
  const meta = await sharp(await readFile(path.join(root, "data", "daily-batch", `${designId}.png`))).metadata();
  assert.equal(meta.width, 1024);
  const composited = await sharp(
    await readFile(path.join(root, "data", "daily-batch", printRowMockupName(designId, "live_tee_bloom"))),
  )
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(composited.info.width, 40);
  assert.equal(composited.data[0], 200);
  const middle = (20 * composited.info.width + 20) * composited.info.channels;
  assert.equal(composited.data[middle], 70);
});

test("the first load clears older desk copies once and leaves the live catalog", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-reset-"));
  const batch = path.join(root, "data", "daily-batch");
  const templates = path.join(root, "data", "desk-templates");
  const legacy = path.join(root, "public", "daily-batch");
  const catalog = path.join(root, "public", "catalog");
  await mkdir(batch, { recursive: true });
  await mkdir(templates, { recursive: true });
  await mkdir(legacy, { recursive: true });
  await mkdir(catalog, { recursive: true });
  await writeFile(path.join(batch, "festive-pohutukawa-bells.png"), "old");
  await writeFile(path.join(templates, "live_tee_bloom.json"), "{}");
  await writeFile(path.join(legacy, "nature-bush-fern.png"), "old");
  await writeFile(path.join(catalog, "print-tee-bloom.png"), "live");
  await writeFile(path.join(root, "data", "credentials.json"), "{}");
  const first = await resetOlderDeskDesigns(root);
  assert.equal(first.cleared, true);
  assert.equal(existsSync(path.join(batch, "festive-pohutukawa-bells.png")), false);
  assert.equal(existsSync(path.join(templates, "live_tee_bloom.json")), false);
  assert.equal(existsSync(path.join(legacy, "nature-bush-fern.png")), false);
  assert.equal(await readFile(path.join(catalog, "print-tee-bloom.png"), "utf8"), "live");
  assert.equal(await readFile(path.join(root, "data", "credentials.json"), "utf8"), "{}");
  await writeFile(path.join(batch, "wildlife-tui.png"), "new");
  const second = await resetOlderDeskDesigns(root);
  assert.equal(second.cleared, false);
  assert.equal(await readFile(path.join(batch, "wildlife-tui.png"), "utf8"), "new");
  assert.equal(await readFile(path.join(catalog, "print-tee-bloom.png"), "utf8"), "live");
  const page = readFileSync(new URL("../app/prints/page.tsx", import.meta.url), "utf8");
  const client = readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8");
  assert.match(page, /resetOlderDeskDesigns/);
  assert.match(client, /overflow-x-auto/);
  assert.match(client, /shrink-0/);
  assert.match(client, /Edit AI image/);
  assert.match(client, /Zoom/);
  assert.doesNotMatch(client, /ffmpeg|mp4|webm/i);
  assert.doesNotMatch(page, /publish\.json/);
});

test("a new product image replaces older dropdown products and leaves the catalog", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-desk-product-"));
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  await writeFile(path.join(catalog, "print-tee-bloom.png"), "keep-catalog");
  const hoodie = deskProductFromCatalog({
    blueprintId: 66,
    title: "Zip hoodie",
    brand: "Gildan",
    model: "18600",
  });
  assert.equal(hoodie.id, "live_hoodie_bloom");
  await saveDeskProduct(hoodie, root);
  await writeTemplateImage(hoodie.id, await png(8, 8, 4), "png", root);
  const sleeve = deskProductFromCatalog({
    blueprintId: 80,
    title: "Unisex Ultra Cotton Long Sleeve Tee",
    brand: "Gildan",
    model: "2400",
  });
  assert.equal(sleeve.id, "blueprint_80");
  assert.equal(sleeve.product, "Gildan 2400");
  await writeTemplateImage(sleeve.id, await png(8, 8, 5), "png", root);
  await saveDeskProduct(sleeve, root);
  const current = await readDeskProduct(root);
  assert.equal(current?.id, "blueprint_80");
  assert.equal(current?.name, "Unisex Ultra Cotton Long Sleeve Tee");
  assert.equal(await readTemplateImage(hoodie.id, root), null);
  assert.equal((await readTemplateImage(sleeve.id, root))?.bytes.byteLength > 0, true);
  assert.equal(await readFile(path.join(catalog, "print-tee-bloom.png"), "utf8"), "keep-catalog");
  assert.equal(existsSync(path.join(root, "public", "catalog", "blueprint_80.png")), false);
});

test("a catalog screenshot name fills the product and an HTML answer stays a sentence", async () => {
  const gildan = {
    blueprintId: 80,
    title: "Unisex Ultra Cotton Long Sleeve Tee",
    brand: "Gildan",
    model: "2400",
  };
  const decision = resolveUploadedProduct({
    text: "Unisex Ultra Cotton Long Sleeve Tee\nGildan 2400\nDTG from USD 12.83",
    products: [gildan, { blueprintId: 6, title: "Unisex Heavy Cotton Tee", brand: "Gildan", model: "5000" }],
    unavailable: false,
  });
  assert.equal(decision.reason, "match");
  assert.equal(catalogLabel(decision.hit || gildan), "Unisex Ultra Cotton Long Sleeve Tee · Gildan 2400");
  assert.equal(resolveUploadedProduct({ text: "no readable name", products: [gildan], unavailable: false }).reason, "none");
  assert.throws(() => parseDeskJson("<!DOCTYPE html>"), new RegExp(DESK_PAGE_INSTEAD_OF_DATA));
  assert.doesNotMatch(DESK_PAGE_INSTEAD_OF_DATA, /DOCTYPE|pollinations/i);

  const root = await mkdtemp(path.join(tmpdir(), "fernora-screenshot-"));
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  await writeFile(path.join(catalog, "print-tee-bloom.png"), "keep-catalog");
  const product = deskProductFromCatalog(decision.hit || gildan);
  await writeTemplateImage(product.id, await png(8, 8, 7), "png", root);
  await saveDeskProduct(product, root);
  assert.equal((await readDeskProduct(root))?.name, "Unisex Ultra Cotton Long Sleeve Tee");
  assert.equal(await readFile(path.join(catalog, "print-tee-bloom.png"), "utf8"), "keep-catalog");
  assert.equal(existsSync(path.join(root, "public", "catalog", `${product.id}.png`)), false);

  const client = readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8");
  const productRoute = readFileSync(new URL("../app/api/prints/row/product/route.ts", import.meta.url), "utf8");
  const catalogRoute = readFileSync(new URL("../app/api/prints/row/catalog/route.ts", import.meta.url), "utf8");
  const quoteRoute = readFileSync(new URL("../app/api/prints/row/quote/route.ts", import.meta.url), "utf8");
  const rowRoute = readFileSync(new URL("../app/api/prints/row/route.ts", import.meta.url), "utf8");
  assert.match(client, /parseDeskJson/);
  assert.match(client, /productionLabel/);
  assert.match(client, /quote\?\.colors/);
  assert.doesNotMatch(client, /Choose a Printify product, then add its image/);
  assert.doesNotMatch(client, /pollinationsApiKey:\s*creds/);
  assert.match(productRoute, /readCatalogImageText/);
  assert.match(productRoute, /Response\.json/);
  assert.doesNotMatch(productRoute, /public\/catalog/);
  assert.doesNotMatch(productRoute, /pollinationsApiKey|etsy|shopify|publish/i);
  assert.match(catalogRoute, /Response\.json/);
  assert.match(quoteRoute, /productionLabel/);
  assert.doesNotMatch(quoteRoute, /Shipping to New Zealand/);
  assert.match(rowRoute, /pollinationsKeySet: Boolean\(creds\.pollinationsApiKey\)/);
  assert.doesNotMatch(rowRoute, /pollinationsApiKey:\s*creds\.pollinationsApiKey/);
  assert.match(rowRoute, /Desk · |printRowDeskTitle|submitCleanDesigns/);
});
