import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  CATALOG_UNAVAILABLE,
  MISSING_DESCRIPTION,
  MISSING_PRINT_PRICE,
  MISSING_PRINTIFY_TOKEN,
  MISSING_SHIP_PRICE,
  plainPrintifyText,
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
        { id: 9, title: "Embroidery" },
        { id: 3, title: "DTG" },
      ]);
    }
    if (url.endsWith("/print_providers/3/variants.json")) {
      return json({ variants: [{ id: 1, cost: 1283 }, { id: 2, cost: 1490 }] });
    }
    if (url.endsWith("/print_providers/3/shipping.json")) {
      return json({
        profiles: [
          { countries: ["US"], first_item: { cost: 450, currency: "USD" } },
          { countries: ["NZ"], first_item: { cost: 899, currency: "USD" } },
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
  assert.equal(quote.printingLabel, "Printing from USD 12.83.");
  assert.equal(quote.shippingLabel, "Shipping to New Zealand USD 8.99.");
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
  assert.equal(noToken.printingLabel, null);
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

  const source = readFileSync(new URL("./printify-quote.ts", import.meta.url), "utf8");
  const testSource = readFileSync(new URL("./printify-quote.test.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\/shops\//);
  assert.doesNotMatch(source, /method:\s*"POST"|method:\s*"PUT"|method:\s*"DELETE"/);
  assert.doesNotMatch(source, /etsy|shopify|publish\.json/i);
  assert.doesNotMatch(testSource, /await fetch\(/);
  assert.doesNotMatch(testSource, /api\.printify\.com/);
});
