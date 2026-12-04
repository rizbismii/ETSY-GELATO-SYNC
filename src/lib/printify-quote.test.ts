import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { matchCatalogText, NO_CATALOG_MATCH, resolveUploadedProduct } from "./catalog-match.ts";
import { DESK_PAGE_INSTEAD_OF_DATA, parseDeskJson } from "./desk-json.ts";
import {
  CATALOG_UNAVAILABLE,
  MISSING_DESCRIPTION,
  MISSING_PRINT_PRICE,
  MISSING_PRINTIFY_TOKEN,
  MISSING_SHIP_PRICE,
  PRINTIFY_PAGE_INSTEAD_OF_DATA,
  plainPrintifyText,
  matchPrintifyBlueprint,
  readPrintifyQuote,
  searchPrintifyBlueprints,
} from "./printify-quote.ts";

const blueprint = {
  id: 80,
  title: "Unisex Ultra Cotton Long Sleeve Tee",
  brand: "Gildan",
  model: "2400",
  description: "<p>Soft cotton long sleeve.</p>",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

test("prices are read for New Zealand and a missing token keeps a sentence", async () => {
  const calls: string[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls.push(url);
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"), "Bearer test-token-value-123456");
    if (url.endsWith("/blueprints/80.json")) return json(blueprint);
    if (url.endsWith("/print_providers.json")) {
      return json([
        { id: 9, title: "Stitch House", decoration_methods: ["embroidery"] },
        { id: 30, title: "OPT OnDemand", decoration_methods: ["dtg"] },
      ]);
    }
    if (url.endsWith("/print_providers/30/variants.json")) {
      return json({
        variants: [
          { id: 1, cost: 1283, options: { color: "White", size: "S" } },
          { id: 2, cost: 1490, options: { color: "Black", size: "S" } },
        ],
      });
    }
    if (url.endsWith("/print_providers/30/shipping.json")) {
      return json({
        profiles: [
          { countries: ["US"], first_item: { cost: 450, currency: "USD" } },
          { countries: ["AU"], first_item: { cost: 650, currency: "USD" } },
          { countries: ["NZ"], first_item: { cost: 899, currency: "USD" } },
          { countries: ["REST_OF_THE_WORLD"], first_item: { cost: 1100, currency: "USD" } },
        ],
      });
    }
    return json({ message: "no" }, 404);
  };

  const quote = await readPrintifyQuote({
    blueprintId: 80,
    token: "test-token-value-123456",
    fetchImpl,
  });
  assert.equal(quote.description, "Soft cotton long sleeve.");
  assert.equal(quote.productionLabel, "Production cost from USD 12.83.");
  assert.equal(quote.printingLabel, "Print price from USD 12.83.");
  assert.deepEqual(
    quote.colors.map((row) => row.name),
    ["White", "Black"],
  );
  assert.equal(quote.colors[0]?.hex, "#ffffff");
  assert.match(quote.shippingLabel || "", /USD 4\.50 to the United States/);
  assert.match(quote.shippingLabel || "", /USD 6\.50 to Australia/);
  assert.match(quote.shippingLabel || "", /USD 8\.99 to New Zealand/);
  assert.match(quote.shippingLabel || "", /USD 11\.00 to the rest of the world/);
  assert.doesNotMatch(quote.shippingLabel || "", /^Shipping to New Zealand/);
  assert.equal(quote.note, null);
  assert.equal(calls.some((url) => url.includes("/shops/")), false);
  assert.equal(calls.some((url) => url.includes("variants")), true);

  const quiet: string[] = [];
  const noToken = await readPrintifyQuote({
    blueprintId: 80,
    token: "",
    fetchImpl: async (url: string) => {
      quiet.push(url);
      if (url.includes("variants") || url.includes("shipping") || url.includes("print_providers")) {
        throw new Error("prices were requested without a token");
      }
      return json(blueprint);
    },
  });
  assert.equal(noToken.productionLabel, null);
  assert.equal(noToken.printingLabel, null);
  assert.deepEqual(noToken.colors, []);
  assert.equal(noToken.shippingLabel, null);
  assert.equal(noToken.note, MISSING_PRINTIFY_TOKEN);
  assert.equal(noToken.description, "Soft cotton long sleeve.");
  assert.equal(quiet.length, 1);

  const missing = await readPrintifyQuote({
    blueprintId: 80,
    token: "test-token-value-123456",
    fetchImpl: async (url: string) => {
      if (url.endsWith("/blueprints/80.json")) return json({ ...blueprint, description: "" });
      if (url.endsWith("/print_providers.json")) return json([{ id: 3, title: "DTG" }]);
      if (url.includes("variants")) return json({ variants: [] });
      return json({ profiles: [{ countries: ["US"], first_item: { cost: 450 } }] });
    },
  });
  assert.equal(missing.productionLabel, null);
  assert.equal(missing.printingLabel, null);
  assert.match(missing.note || "", new RegExp(MISSING_PRINT_PRICE));
  assert.match(missing.note || "", new RegExp(MISSING_SHIP_PRICE));
  assert.match(missing.note || "", new RegExp(MISSING_DESCRIPTION));

  const found = await searchPrintifyBlueprints("long sleeve", {
    fetchImpl: async () =>
      json([
        blueprint,
        { id: 6, title: "Heavy Cotton Tee", brand: "Gildan", model: "5000" },
      ]),
  });
  assert.equal(found.unavailable, false);
  assert.equal(found.products.length, 1);
  assert.equal(found.products[0]?.blueprintId, 80);

  const down = await searchPrintifyBlueprints("tee", {
    fetchImpl: async () => json({ message: "no" }, 503),
  });
  assert.equal(down.unavailable, true);
  assert.deepEqual(down.products, []);
  assert.equal(plainPrintifyText("<script>alert(1)</script><p>Hello</p>"), "Hello");
  assert.equal(CATALOG_UNAVAILABLE, "Printify did not return products. The form is still here.");
  assert.equal(NO_CATALOG_MATCH, "Printify did not return a matching product. The form is still here.");
  assert.equal(PRINTIFY_PAGE_INSTEAD_OF_DATA, "Printify returned a page instead of data. The form is still here.");
  assert.doesNotMatch(PRINTIFY_PAGE_INSTEAD_OF_DATA, /DOCTYPE/);
  assert.equal(DESK_PAGE_INSTEAD_OF_DATA, "The desk returned a page instead of data. The form is still here.");
  assert.throws(() => parseDeskJson("<!DOCTYPE html><html></html>"), new RegExp(DESK_PAGE_INSTEAD_OF_DATA));
  assert.equal(parseDeskJson<{ ok: boolean }>('{"ok":true}').ok, true);

  const split = await readPrintifyQuote({
    blueprintId: 80,
    token: "test-token-value-123456",
    fetchImpl: async (url: string) => {
      if (url.endsWith("/blueprints/80.json")) return json(blueprint);
      if (url.endsWith("/print_providers.json")) return json([{ id: 30, title: "OPT OnDemand", decoration_methods: ["dtg"] }]);
      if (url.includes("/variants.json")) {
        return json({
          variants: [
            { id: 1, cost: 900, price: 1283, options: { color: "White", size: "S" } },
            { id: 2, costs: { blank: 800, printing: 483 }, options: { colour: "Navy", size: "M" } },
          ],
        });
      }
      if (url.includes("/shipping/standard.json")) {
        return json({
          data: [
            {
              attributes: {
                country: { code: "GB" },
                shippingCost: { firstItem: { amount: 720, currency: "USD" } },
              },
            },
            {
              attributes: {
                country: { code: "NZ" },
                shippingCost: { firstItem: { amount: 899, currency: "USD" } },
              },
            },
          ],
        });
      }
      return json({ profiles: [] });
    },
  });
  assert.equal(split.productionLabel, "Production cost from USD 8.00.");
  assert.equal(split.printingLabel, "Print price from USD 4.83.");
  assert.deepEqual(split.colors.map((row) => row.name), ["White", "Navy"]);
  assert.match(split.shippingLabel || "", /USD 7\.20 to the United Kingdom/);
  assert.match(split.shippingLabel || "", /USD 8\.99 to New Zealand/);

  const htmlQuote = await readPrintifyQuote({
    blueprintId: 80,
    token: "test-token-value-123456",
    fetchImpl: async () =>
      new Response("<!DOCTYPE html><html>no prices</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
  });
  assert.equal(htmlQuote.printingLabel, null);
  assert.equal(htmlQuote.shippingLabel, null);
  assert.equal(htmlQuote.note, `${PRINTIFY_PAGE_INSTEAD_OF_DATA} ${MISSING_DESCRIPTION}`);
  assert.doesNotMatch(htmlQuote.note || "", /DOCTYPE/);

  const htmlSearch = await searchPrintifyBlueprints("tee", {
    fetchImpl: async () => new Response("<!DOCTYPE html>", { status: 502, headers: { "Content-Type": "text/html" } }),
  });
  assert.equal(htmlSearch.unavailable, true);
  assert.deepEqual(htmlSearch.products, []);

  const gildan = {
    blueprintId: 80,
    title: "Unisex Ultra Cotton Long Sleeve Tee",
    brand: "Gildan",
    model: "2400",
  };
  const named = matchCatalogText("Catalog\nUnisex Ultra Cotton Long Sleeve Tee\nGildan 2400\nfrom USD 12.83", [
    { blueprintId: 6, title: "Unisex Heavy Cotton Tee", brand: "Gildan", model: "5000" },
    gildan,
    { blueprintId: 12, title: "Long Sleeve", brand: "Other", model: "1" },
  ]);
  assert.equal(named?.blueprintId, 80);
  assert.equal(
    matchCatalogText("a white shirt on a table", [gildan])?.blueprintId,
    undefined,
  );
  const resolved = resolveUploadedProduct({
    text: "Unisex Ultra Cotton Long Sleeve Tee\nGildan 2400",
    products: [gildan, { blueprintId: 6, title: "Unisex Heavy Cotton Tee", brand: "Gildan", model: "5000" }],
    unavailable: false,
  });
  assert.equal(resolved.reason, "match");
  assert.equal(resolved.hit?.model, "2400");
  assert.equal(
    resolveUploadedProduct({ text: "plain garment", products: [gildan], unavailable: false }).reason,
    "none",
  );
  assert.equal(
    resolveUploadedProduct({ text: "", products: [], unavailable: true, picked: gildan }).reason,
    "picked",
  );

  const matchedCalls: string[] = [];
  const matched = await matchPrintifyBlueprint("Unisex Ultra Cotton Long Sleeve Tee\nGildan 2400", {
    fetchImpl: async (url: string) => {
      matchedCalls.push(url);
      return json([
        { id: 80, title: "Unisex Ultra Cotton Long Sleeve Tee", brand: "Gildan", model: "2400" },
        { id: 6, title: "Unisex Heavy Cotton Tee", brand: "Gildan", model: "5000" },
      ]);
    },
  });
  assert.equal(matched.unavailable, false);
  assert.equal(matched.product?.blueprintId, 80);
  assert.equal(matchedCalls.length, 1);
  assert.match(matchedCalls[0] || "", /\/catalog\/blueprints\.json$/);
  assert.equal(
    (await matchPrintifyBlueprint("  ", { fetchImpl: async () => { throw new Error("network"); } })).product,
    null,
  );

  const source = readFileSync(new URL("./printify-quote.ts", import.meta.url), "utf8");
  const testSource = readFileSync(new URL("./printify-quote.test.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\/shops\//);
  assert.doesNotMatch(source, /method:\s*"POST"|method:\s*"PUT"|method:\s*"DELETE"/);
  assert.doesNotMatch(source, /etsy|shopify|publish\.json/i);
  assert.doesNotMatch(testSource, /await fetch\(/);
  assert.doesNotMatch(testSource, /api\.printify\.com/);
});
