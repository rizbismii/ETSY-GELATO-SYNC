import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applySoldTemplate, prepareDailyBatch } from "./daily-batch.ts";
import { parseTemplateImageId } from "./template-image.ts";
import {
  CODED_BLANK_LIMIT_NOTE,
  CODED_CATALOG_DESIGN_BLANKS,
  mergePrintifyDesignTemplates,
  printifyTemplateNotice,
  withCodedDesignTemplates,
  type CatalogBlueprint,
} from "./design-templates.ts";
const gildan: CatalogBlueprint = {
  id: 80,
  title: "Unisex Ultra Cotton Long Sleeve Tee",
  brand: "Gildan",
  model: "2400",
};

test("a selected template names itself, and each design on its own blank does too", () => {
  assert.equal(printifyTemplateNotice(null), "Each design on its own blank is selected.");
  const [blank] = CODED_CATALOG_DESIGN_BLANKS;
  assert.equal(
    printifyTemplateNotice({ name: blank.name, product: blank.product }),
    "Unisex Ultra Cotton Long Sleeve Tee · Gildan 2400 is selected.",
  );
  assert.match(CODED_BLANK_LIMIT_NOTE, /blanks already coded/);
  assert.match(CODED_BLANK_LIMIT_NOTE, /will not appear until it is in that list/);
  const page = readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8");
  assert.match(page, /role="status"/);
  assert.match(page, /blankNotice\(blank\)/);
  const select = page.slice(page.indexOf('id="blank"'), page.indexOf("</select>"));
  assert.equal(select.includes("onSubmit"), false);
  assert.match(select, /setBlankId\(event\.target\.value\)/);
});

test("Gildan 2400 is listed when the catalog shows it, and a new shop blueprint can be selected", () => {
  const hidden = mergePrintifyDesignTemplates({ blueprints: [], shopProducts: [] });
  assert.equal(hidden.some((row) => row.id === "catalog_gildan_2400"), false);
  assert.equal(hidden.length, 9);

  const wrong = mergePrintifyDesignTemplates({
    blueprints: [{ ...gildan, brand: "Other" }],
    shopProducts: [],
  });
  assert.equal(wrong.some((row) => row.product === "Gildan 2400"), false);

  const visible = mergePrintifyDesignTemplates({
    blueprints: [gildan],
    shopProducts: [
      { id: "already", title: "Grow with purpose tee", blueprintId: 6 },
      { id: "same-blank", title: "My long sleeve", blueprintId: 80 },
      { id: "extra", title: "Fernora camp mug", blueprintId: 999 },
    ],
  });
  const sleeve = visible.find((row) => row.id === "catalog_gildan_2400");
  assert.ok(sleeve);
  assert.equal(sleeve?.name, "Unisex Ultra Cotton Long Sleeve Tee");
  assert.equal(sleeve?.product, "Gildan 2400");
  assert.equal(visible.filter((row) => row.id === "catalog_gildan_2400" || row.id === "shop_80").length, 1);
  assert.equal(visible.some((row) => row.id === "shop_6"), false);
  const mug = visible.find((row) => row.id === "shop_999");
  assert.equal(mug?.name, "Fernora camp mug");

  const rows = applySoldTemplate(prepareDailyBatch(), "catalog_gildan_2400", visible);
  assert.equal(rows.length, 16);
  assert.equal(new Set(rows.map((row) => row.blankId)).size, 1);
  assert.equal(rows[0]?.product, "Gildan 2400");
  assert.equal(rows.filter((row) => row.collar).length, 0);
  assert.equal(rows[0]?.lettering, false);

  const saved = withCodedDesignTemplates(hidden);
  assert.equal(applySoldTemplate(prepareDailyBatch(), "catalog_gildan_2400", saved)[0]?.product, "Gildan 2400");
  assert.equal(parseTemplateImageId("catalog_gildan_2400"), "catalog_gildan_2400");
  assert.equal(parseTemplateImageId("shop_999"), "shop_999");
  assert.throws(() => parseTemplateImageId("../catalog_gildan_2400"));
});

test("the catalog lists Gildan 2400 without a shop token, and shop products stay empty", () => {
  const templates = mergePrintifyDesignTemplates({
    blueprints: [gildan],
    shopProducts: [],
  });
  const sleeve = templates.find((row) => row.id === "catalog_gildan_2400");
  assert.equal(sleeve?.name, "Unisex Ultra Cotton Long Sleeve Tee");
  assert.equal(sleeve?.product, "Gildan 2400");
  assert.match(sleeve?.name || "", /Long Sleeve/);
  assert.equal(templates.some((row) => row.id.startsWith("shop_")), false);

  const denied = mergePrintifyDesignTemplates({ blueprints: [], shopProducts: [] });
  assert.equal(denied.some((row) => row.id === "catalog_gildan_2400"), false);
  assert.equal(denied.some((row) => row.id.startsWith("shop_")), false);

  const loader = readFileSync(new URL("./design-templates-load.ts", import.meta.url), "utf8");
  const printify = readFileSync(new URL("./printify.ts", import.meta.url), "utf8");
  const desk = readFileSync(new URL("./desk-printify-create.ts", import.meta.url), "utf8");
  const testSource = readFileSync(new URL("./design-templates.test.ts", import.meta.url), "utf8");
  assert.match(loader, /if \(!response\.ok\) return null/);
  assert.match(loader, /listShopDesignProducts/);
  assert.match(printify, /if \(!token\) return \[\]/);
  assert.match(desk, /visible: false/);
  assert.match(desk, /This product has no Printify blueprint or variant|MISSING_DESK_VARIANT/);
  assert.doesNotMatch(desk, /publish\.json/);
  assert.doesNotMatch(testSource, /api\.printify\.com/);
  assert.doesNotMatch(loader, /method:\s*"POST"|method:\s*"PUT"|method:\s*"DELETE"/);
});
