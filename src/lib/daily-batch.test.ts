import assert from "node:assert/strict";
import { existsSync, readFileSync, symlinkSync } from "node:fs";
import { test } from "node:test";
import { FERNORA_PRINTIFY_STARTERS } from "./printify-products.ts";
import { lutimes, mkdir, mkdtemp, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  DAILY_THEMES,
  DAILY_WORD_OPTIONS,
  DEFAULT_DAILY_LETTERING,
  FERNORA_COLLAR_PRINT,
  dailyBatchLabel,
  dailyBatchSummary,
  applyPromptMap,
  applySoldTemplate,
  deskDesignTitle,
  designsToSave,
  markClean,
  markGlanced,
  phraseForTheme,
  prepareDailyBatch,
  SOLD_PRINTIFY_TEMPLATES,
} from "./daily-batch.ts";
import { imageEditPrompt } from "./image-edit.ts";
import {
  clearDeskBatch,
  clearOldDeskDesigns,
  deleteDeskDesign,
  legacyPublicDeskDirectory,
  resolveDeskBatchFile,
  saveDeskBatch,
} from "./daily-batch-desk.ts";
import { readTemplateImage, writeTemplateImage } from "./template-image.ts";
import { isDeskOnlyPrintifyTitle, isRemovablePrintifyExtra } from "./printify-products.ts";

const allLines = DAILY_THEMES.flatMap((theme) => DAILY_WORD_OPTIONS[theme].map((row) => row.line));

test("daily batch is 16 designs on blanks the shop already sells", () => {
  const rows = prepareDailyBatch();
  assert.ok(rows.length >= 15 && rows.length <= 20);
  assert.equal(rows.length, 16);
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  for (const theme of DAILY_THEMES) {
    assert.equal(rows.filter((row) => row.theme === theme).length, 4);
  }
  const catalog = readFileSync(new URL("./live-catalog.ts", import.meta.url), "utf8");
  const catalogIds = catalog.match(/export const LIVE_CATALOG_IDS = \[([\s\S]*?)\] as const/)?.[1] || "";
  for (const row of rows) {
    assert.match(catalogIds, new RegExp(`"${row.blankId}"`));
    assert.ok(FERNORA_PRINTIFY_STARTERS.some((spec) => spec.key === row.blankId));
    assert.ok(existsSync(`public${row.mockup}`));
  }
});

test("no words is the default and lettering stays off until a listed line is picked", () => {
  const plain = prepareDailyBatch();
  assert.equal(DEFAULT_DAILY_LETTERING.mode, "none");
  assert.equal(dailyBatchSummary(plain).withWords, 0);
  assert.equal(dailyBatchSummary(plain).withoutWords, 16);
  for (const row of plain) {
    assert.equal(row.lettering, false);
    assert.equal(row.phrase, null);
    assert.match(row.prompt, /No words, no letters, no numbers/);
    for (const line of allLines) assert.equal(row.prompt.includes(`"${line}"`), false);
  }

  const ignored = prepareDailyBatch({
    mode: "words",
    phrases: { christmas: "Not a real line", summer: "  " },
  });
  assert.equal(dailyBatchSummary(ignored).withWords, 0);

  const christmas = prepareDailyBatch({
    mode: "words",
    phrases: { christmas: "Pohutukawa Christmas" },
  });
  assert.equal(dailyBatchSummary(christmas).withWords, 4);
  for (const row of christmas) {
    if (row.theme === "christmas") {
      assert.equal(row.lettering, true);
      assert.match(row.prompt, /"Pohutukawa Christmas"/);
      assert.match(row.prompt, /No other lettering/);
      assert.doesNotMatch(row.prompt, /No words, no letters/);
    } else {
      assert.equal(row.lettering, false);
      assert.match(row.prompt, /No words, no letters/);
    }
  }

  assert.equal(phraseForTheme("christmas", { mode: "none" }), null);
  assert.equal(
    phraseForTheme("nature", { mode: "words", phrases: { nature: "Bush light" } }),
    "Bush light",
  );
});

test("every tee includes the Fernora collar logo and other blanks do not", () => {
  assert.ok(existsSync(`public${FERNORA_COLLAR_PRINT.file}`));
  const rows = prepareDailyBatch();
  const tees = rows.filter((row) => row.blankId === "live_tee_bloom");
  assert.equal(tees.length, 4);
  assert.equal(dailyBatchSummary(rows).collars, 4);
  for (const row of tees) {
    assert.equal(row.collar?.file, "/catalog/print-tee-bloom-neck.png");
    assert.equal(row.collar?.label, "Fernora brand logo");
    assert.equal(row.collar?.width, 750);
    assert.match(row.prompt, /collar print carries the brand logo/);
  }
  for (const row of rows.filter((item) => item.blankId !== "live_tee_bloom")) {
    assert.equal(row.collar, null);
    assert.doesNotMatch(row.prompt, /collar/i);
  }
});

test("push keeps only designs that were glanced and marked clean", () => {
  const rows = prepareDailyBatch();
  const first = rows[0];
  const second = rows[1];
  let marks = markGlanced({}, first.id, true);
  marks = markClean(marks, first.id, true);
  marks = markClean(marks, second.id, true);
  assert.equal(marks[second.id], undefined);
  marks = markGlanced(marks, second.id, true);
  marks = markClean(marks, second.id, true);
  marks = markGlanced(marks, second.id, false);
  assert.equal(marks[second.id].clean, false);
  const saved = designsToSave(rows, marks);
  assert.deepEqual(saved.map((row) => row.id), [first.id]);
});

test("clear removes desk batch files and leaves files outside that folder", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-batch-"));
  const desk = path.join(root, "daily-batch");
  await mkdir(desk);
  const rows = prepareDailyBatch().slice(0, 1);
  await saveDeskBatch(desk, rows);
  await writeFile(path.join(desk, `${rows[0].id}.png`), "img");
  await writeFile(path.join(desk, "notes.txt"), "keep");
  await writeFile(path.join(root, "credentials.json"), "{}");
  assert.throws(() => resolveDeskBatchFile(desk, "../credentials"));
  const removed = await clearDeskBatch(desk);
  assert.deepEqual(removed, [`${rows[0].id}.json`, `${rows[0].id}.png`]);
  assert.equal(existsSync(path.join(desk, "notes.txt")), true);
  assert.equal(existsSync(path.join(root, "credentials.json")), true);
  assert.equal(existsSync(path.join(desk, `${rows[0].id}.json`)), false);
});

test("the batch stays on the prints page and does not delete shop products", () => {
  const lib = readFileSync(new URL("./daily-batch.ts", import.meta.url), "utf8");
  const desk = readFileSync(new URL("./daily-batch-desk.ts", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/prints/daily/route.ts", import.meta.url), "utf8");
  const prints = [
    readFileSync(new URL("../app/prints/page.tsx", import.meta.url), "utf8"),
    readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8"),
  ].join("\n");
  assert.equal(existsSync(new URL("../app/prints/daily/page.tsx", import.meta.url)), false);
  assert.match(prints, /data-print-row/);
  assert.match(prints, /overflow-x-auto/);
  assert.match(prints, /Submit \{chosen\.length\} to Printify/);
  assert.match(prints, /disabled=\{busy !== null \|\| chosen\.length === 0\}/);
  assert.match(prints, /type="checkbox"/);
  assert.doesNotMatch(prints, /href=["']\/prints\/daily["']/);
  assert.doesNotMatch(prints, /Add a design image first/);
  assert.doesNotMatch(prints, /No desk image yet/);
  for (const source of [lib, desk, route]) {
    assert.doesNotMatch(source, /from ["']@\/lib\/(printify|etsy|shopify|credentials|desk-credentials)/);
    assert.doesNotMatch(source, /\/api\/prints\/push/);
    assert.doesNotMatch(source, /\/api\/listings/);
    assert.doesNotMatch(source, /openai/i);
    assert.doesNotMatch(source, /credentials\.json/);
  }
  assert.match(route, /action === "clear"/);
  assert.match(route, /clearOldDeskDesigns\(dir\)/);
  assert.match(route, /clearOldDeskDesigns\(legacyPublicDeskDirectory\(\)\)/);
  const getHandler = route.slice(route.indexOf("export async function GET"), route.indexOf("export async function POST"));
  assert.doesNotMatch(getHandler, /clearOldDeskDesigns|clearDeskBatch/);
  assert.match(route, /action === "push"/);
  assert.match(route, /action === "delete"/);
  assert.match(prints, /resetOlderDeskDesigns/);
  assert.match(dailyBatchLabel(new Date("2026-11-28T04:00:00Z")), /2026/);
  const submit = readFileSync(new URL("../app/api/prints/submit/route.ts", import.meta.url), "utf8");
  const submitLib = readFileSync(new URL("./desk-submit.ts", import.meta.url), "utf8");
  for (const source of [submit, submitLib]) {
    assert.match(source, /designsToSave|submitCleanDesigns/);
    assert.doesNotMatch(source, /publish\.json/);
    assert.doesNotMatch(source, /method:\s*"DELETE"/);
    assert.doesNotMatch(source, /syncFernoraCatalogToShopify/);
    assert.doesNotMatch(source, /deletePrintify/);
    assert.doesNotMatch(source, /from ["']@\/lib\/(etsy|shopify)/);
  }
  const creator = readFileSync(new URL("./desk-printify-create.ts", import.meta.url), "utf8");
  assert.match(creator, /visible: false/);
  assert.doesNotMatch(creator, /publish\.json/);
  assert.doesNotMatch(creator, /DELETE/);
  assert.doesNotMatch(creator, /syncFernora/);
  assert.doesNotMatch(creator, /deletePrintify/);
  assert.doesNotMatch(creator, /writeFile/);
  const wrapper = readFileSync(new URL("./printify.ts", import.meta.url), "utf8");
  const start = wrapper.indexOf("export async function createUnpublishedPrintifyDesign");
  const end = wrapper.indexOf("export async function upsertPrintifyCatalogItem");
  const body = wrapper.slice(start, end);
  assert.ok(start > 0 && end > start);
  assert.match(body, /createDeskPrintifyDesign/);
  assert.doesNotMatch(body, /publish\.json/);
  assert.doesNotMatch(body, /DELETE/);
  assert.doesNotMatch(body, /syncFernora/);
  assert.doesNotMatch(body, /deletePrintify/);
});

test("a sold Printify template receives every design and the tee keeps the collar", () => {
  const rows = applySoldTemplate(prepareDailyBatch(), "live_tee_bloom");
  assert.ok(rows.length >= 15 && rows.length <= 20);
  assert.equal(rows.length, 16);
  assert.equal(new Set(rows.map((row) => row.blankId)).size, 1);
  assert.equal(rows[0].blankId, "live_tee_bloom");
  assert.equal(rows.filter((row) => row.collar).length, 16);
  const poster = applySoldTemplate(prepareDailyBatch(), "live_poster");
  assert.equal(poster.filter((row) => row.collar).length, 0);
  for (const row of poster) {
    assert.equal(row.blankId, "live_poster");
    assert.doesNotMatch(row.prompt, /collar/i);
  }
  assert.throws(() => applySoldTemplate(prepareDailyBatch(), "not-a-product"));
  assert.equal(SOLD_PRINTIFY_TEMPLATES.length, 9);
});

test("prompt edits replace the generated prompt and desk titles are not catalog titles", () => {
  const edited = applyPromptMap(applySoldTemplate(prepareDailyBatch(), "live_hoodie_bloom"), {
    "christmas-live_tee_bloom": "  A quiet fern, no letters.  ",
  });
  const first = edited.find((row) => row.id === "christmas-live_tee_bloom");
  assert.equal(first?.prompt, "A quiet fern, no letters.");
  assert.equal(first?.blankId, "live_hoodie_bloom");
  const titles = prepareDailyBatch().map((row) => deskDesignTitle(row));
  const reserved = FERNORA_PRINTIFY_STARTERS.flatMap((row) => [row.title, ...(row.aliases || [])]).map((title) =>
    title.trim().toLowerCase(),
  );
  for (const title of titles) {
    assert.match(title, /^Desk · /);
    assert.equal(reserved.includes(title.toLowerCase()), false);
    assert.equal(isDeskOnlyPrintifyTitle(title), true);
  }
  assert.equal(
    isRemovablePrintifyExtra({ id: "p1", title: titles[0] }, new Set(), new Set()),
    false,
  );
  assert.equal(isRemovablePrintifyExtra({ id: "p2", title: "Old extra" }, new Set(), new Set()), true);
  assert.throws(() => applyPromptMap(prepareDailyBatch(), { "christmas-live_tee_bloom": "x".repeat(4001) }));
});

test("delete removes one desk design and leaves the catalog file", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-one-"));
  const desk = path.join(root, "daily-batch");
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  const rows = prepareDailyBatch().slice(0, 1);
  await saveDeskBatch(desk, rows);
  await writeFile(path.join(desk, `${rows[0].id}.png`), "img");
  await writeFile(path.join(catalog, "print-poster-fern-arc.png"), "keep");
  const removed = await deleteDeskDesign(desk, rows[0].id);
  assert.deepEqual(removed.sort(), [`${rows[0].id}.json`, `${rows[0].id}.png`]);
  assert.equal(existsSync(path.join(catalog, "print-poster-fern-arc.png")), true);
  await assert.rejects(() => deleteDeskDesign(desk, "../public/catalog/print-poster-fern-arc"));
  assert.equal(existsSync(path.join(catalog, "print-poster-fern-arc.png")), true);
});

test("clear removes desk copies that are not top-level lowercase names and leaves the live catalog", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-clear-"));
  const desk = path.join(root, "data", "daily-batch");
  const legacy = legacyPublicDeskDirectory(root);
  const catalog = path.join(root, "public", "catalog");
  await mkdir(path.join(desk, "images"), { recursive: true });
  await mkdir(path.join(desk, "catalog"), { recursive: true });
  await mkdir(catalog, { recursive: true });
  await mkdir(legacy, { recursive: true });
  const id = prepareDailyBatch()[0].id;
  await writeFile(path.join(desk, "images", `${id}.PNG`), "nested");
  await writeFile(path.join(desk, "catalog", "catalog-tee-bloom.jpg"), "desk-copy");
  await writeFile(path.join(desk, "notes.txt"), "keep");
  await writeFile(path.join(catalog, "catalog-tee-bloom.jpg"), "live");
  await writeFile(path.join(catalog, "print-tee-bloom.png"), "live-print");
  await writeFile(path.join(legacy, `${id}.png`), "public-copy");
  symlinkSync(path.join(catalog, "print-tee-bloom.png"), path.join(desk, "linked-print.png"));
  symlinkSync(catalog, path.join(desk, "shop-catalog"));
  await writeTemplateImage("live_tee_bloom", Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), "png", root);
  const removed = [...(await clearDeskBatch(desk)), ...(await clearDeskBatch(legacy))];
  assert.equal(removed.includes(`images/${id}.PNG`), true);
  assert.equal(removed.includes("catalog/catalog-tee-bloom.jpg"), true);
  assert.equal(removed.includes("linked-print.png"), true);
  assert.equal(removed.includes(`${id}.png`), true);
  assert.equal(existsSync(path.join(desk, "notes.txt")), true);
  assert.equal(existsSync(path.join(desk, "images", `${id}.PNG`)), false);
  assert.equal(existsSync(path.join(desk, "catalog", "catalog-tee-bloom.jpg")), false);
  assert.equal(existsSync(path.join(catalog, "catalog-tee-bloom.jpg")), true);
  assert.equal(existsSync(path.join(catalog, "print-tee-bloom.png")), true);
  assert.equal(existsSync(path.join(legacy, `${id}.png`)), false);
  assert.equal((await readTemplateImage("live_tee_bloom", root))?.bytes.byteLength, 8);
  await assert.rejects(() => clearDeskBatch(catalog), /live catalog/);
  assert.equal(existsSync(path.join(catalog, "print-tee-bloom.png")), true);
});

test("clear old desk designs keeps today's batch and leaves catalog and template files", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-old-"));
  const desk = path.join(root, "data", "daily-batch");
  const legacy = legacyPublicDeskDirectory(root);
  const catalog = path.join(root, "public", "catalog");
  const templates = path.join(root, "data", "desk-templates");
  await mkdir(catalog, { recursive: true });
  await mkdir(templates, { recursive: true });
  await mkdir(legacy, { recursive: true });
  const rows = prepareDailyBatch().slice(0, 2);
  await saveDeskBatch(desk, [rows[0]]);
  await writeFile(path.join(desk, `${rows[0].id}.png`), "today-img");
  const oldId = rows[1].id;
  const yesterday = new Date(Date.now() - 48 * 60 * 60 * 1000);
  await writeFile(
    path.join(desk, `${oldId}.json`),
    `${JSON.stringify({ id: oldId, prompt: "old", savedAt: yesterday.toISOString() })}\n`,
  );
  await writeFile(path.join(desk, `${oldId}.png`), "old-img");
  await writeFile(path.join(legacy, `${oldId}.png`), "old-public");
  await utimes(path.join(desk, `${oldId}.json`), yesterday, yesterday);
  await utimes(path.join(desk, `${oldId}.png`), yesterday, yesterday);
  await utimes(path.join(legacy, `${oldId}.png`), yesterday, yesterday);
  await writeFile(path.join(catalog, "catalog-tee-bloom.jpg"), "live");
  await utimes(path.join(catalog, "catalog-tee-bloom.jpg"), yesterday, yesterday);
  await writeFile(path.join(templates, "desk-old.json"), '{"updatedAt":"2020-01-01T00:00:00.000Z"}');
  await utimes(path.join(templates, "desk-old.json"), yesterday, yesterday);
  symlinkSync(path.join(catalog, "catalog-tee-bloom.jpg"), path.join(desk, "linked-old.png"));
  await lutimes(path.join(desk, "linked-old.png"), yesterday, yesterday);

  const removed = [...(await clearOldDeskDesigns(desk)), ...(await clearOldDeskDesigns(legacy))];
  assert.equal(removed.includes(`${oldId}.json`), true);
  assert.equal(removed.includes(`${oldId}.png`), true);
  assert.equal(removed.includes("linked-old.png"), true);
  assert.equal(existsSync(path.join(desk, `${rows[0].id}.json`)), true);
  assert.equal(existsSync(path.join(desk, `${rows[0].id}.png`)), true);
  assert.equal(existsSync(path.join(legacy, `${oldId}.png`)), false);
  assert.equal(existsSync(path.join(catalog, "catalog-tee-bloom.jpg")), true);
  assert.equal(readFileSync(path.join(catalog, "catalog-tee-bloom.jpg"), "utf8"), "live");
  assert.equal(readFileSync(path.join(templates, "desk-old.json"), "utf8"), '{"updatedAt":"2020-01-01T00:00:00.000Z"}');
  await assert.rejects(() => clearOldDeskDesigns(catalog), /live catalog/);
  assert.equal(existsSync(path.join(catalog, "catalog-tee-bloom.jpg")), true);
});

test("image edit keeps the typed description and no words unless Words is on", () => {
  assert.equal(imageEditPrompt("  Larger fern, more cream.  ", "words"), "Larger fern, more cream.");
  assert.match(imageEditPrompt("Larger fern", "none"), /Larger fern/);
  assert.match(imageEditPrompt("Larger fern", "none"), /No words, no letters, no numbers/);
  assert.throws(() => imageEditPrompt("   ", "none"));
  const edit = readFileSync(new URL("../app/api/prints/daily/edit/route.ts", import.meta.url), "utf8");
  const upload = readFileSync(new URL("../app/api/prints/daily/template-image/route.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8");
  assert.match(page, /Upload a product image/);
  assert.match(page, /Edit AI image/);
  assert.match(page, /add a mockup/i);
  assert.doesNotMatch(edit, /submitCleanDesigns/);
  assert.doesNotMatch(edit, /publish\.json/);
  assert.doesNotMatch(edit, /public\/catalog/);
  assert.doesNotMatch(upload, /public\/catalog/);
  assert.doesNotMatch(edit, /method:\s*"DELETE"/);
  assert.match(edit, /imageEditPrompt/);
  assert.match(edit, /=== "words" \? "words" : "none"/);
});
