import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  DESK_CATALOG_PRICE_CENTS,
  MISSING_DESK_VARIANT,
  blueprintIdForBlank,
  pickCatalogVariant,
  preferProviders,
} from "./desk-blank.ts";
import { submitCleanDesigns } from "./desk-submit.ts";
import { printRowCheckedRows } from "./print-row.ts";

const SECRET = "pk_test_pollinations_should_not_appear";

type Call = { path: string; method: string; body?: object };

function clientFor(handle: (call: Call) => unknown) {
  const calls: Call[] = [];
  return {
    calls,
    client: {
      async request<T>(requestPath: string, init?: { method?: string; body?: object }): Promise<T> {
        const call = { path: requestPath, method: init?.method || "GET", body: init?.body };
        calls.push(call);
        if (call.method === "PUT" || call.method === "DELETE" || requestPath.includes("publish")) {
          throw new Error(`unexpected ${call.method} ${requestPath}`);
        }
        return handle(call) as T;
      },
    },
  };
}

async function withNoLiveFetch(run: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("live fetch");
  };
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
}

async function hollyDesk() {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-submit-"));
  const dir = path.join(root, "data", "daily-batch");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "christmas-holly-sprig.png"), Buffer.from([1, 2, 3, 4]));
  return root;
}

function holly(blankId: string) {
  const [row] = printRowCheckedRows("christmas", blankId, ["christmas-holly-sprig"]);
  if (!row) throw new Error("Holly sprig was not checked");
  return row;
}

test("a catalog variant is read from the selected blueprint", () => {
  const providers = preferProviders([
    { id: 9, title: "Embroidery" },
    { id: 3, title: "DTG" },
  ]);
  assert.equal(providers[0]?.id, 3);
  const named = preferProviders([
    { id: 41, title: "Stitch Co", decoration_methods: ["embroidery"] },
    { id: 3, title: "Marco Fine Arts", decoration_methods: ["dtg"] },
  ]);
  assert.equal(named[0]?.id, 3);
  assert.equal(pickCatalogVariant({ variants: [{ id: 5, cost: 100 }] }), null);
  assert.deepEqual(
    pickCatalogVariant({
      variants: [{ id: 44001, cost: 1283, placeholders: [{ position: "back" }, { position: "front" }] }],
    }),
    { id: 44001, position: "front", price: 1283 },
  );
  assert.deepEqual(
    pickCatalogVariant({
      id: 3,
      title: "Marco Fine Arts",
      variants: [
        {
          id: 11,
          title: "Black / S",
          options: { color: "Black", size: "S" },
          is_available: true,
          placeholders: [{ position: "front", decoration_method: "dtg" }],
        },
        {
          id: 80,
          title: "White / L",
          options: { color: "White", size: "L" },
          is_available: false,
          placeholders: [{ position: "front", decoration_method: "dtg" }],
        },
        {
          id: 44080,
          title: "White / M",
          options: { color: "White", size: "M" },
          is_available: true,
          placeholders: [
            { position: "back", decoration_method: "dtg" },
            { position: "front", decoration_method: "dtg", height: 3239, width: 2835 },
          ],
        },
      ],
    }),
    { id: 44080, position: "front", price: DESK_CATALOG_PRICE_CENTS },
  );
  assert.equal(
    pickCatalogVariant({
      variants: [
        { id: 1, title: "White / M", is_default: false, placeholders: [{ position: "front" }] },
        { id: 2, title: "Black / S", is_default: true, is_available: true, placeholders: [{ position: "front" }] },
      ],
    })?.id,
    2,
  );
  assert.equal(blueprintIdForBlank("blueprint_80"), 80);
  assert.equal(blueprintIdForBlank("catalog_gildan_2400"), 80);
  assert.equal(blueprintIdForBlank("uploaded-photo"), 0);
  assert.equal(MISSING_DESK_VARIANT, "This product has no Printify blueprint or variant.");
  assert.equal(MISSING_DESK_VARIANT.split(".").filter(Boolean).length, 1);
  assert.equal(DESK_CATALOG_PRICE_CENTS, 1283);
});

test("one checked design on Gildan 2400 creates one unpublished Desk product", async () => {
  const root = await hollyDesk();
  const row = holly("blueprint_80");
  assert.equal(row.title, "Holly sprig");
  const { calls, client } = clientFor((call) => {
    if (call.path === "/shops.json") return [{ id: 7, title: "Fernora", sales_channel: "disconnected" }];
    if (call.path.startsWith("/shops/7/products.json?")) return { current_page: 1, last_page: 1, data: [] };
    if (call.path === "/catalog/blueprints/80/print_providers.json") {
      return [
        { id: 9, title: "Embroidery" },
        { id: 3, title: "DTG" },
      ];
    }
    if (call.path === "/catalog/blueprints/80/print_providers/3/variants.json") {
      return {
        variants: [{ id: 44001, title: "White / M", cost: 1283, placeholders: [{ position: "front" }] }],
      };
    }
    if (call.path.endsWith("/variants.json")) return { variants: [] };
    if (call.method === "POST" && call.path === "/uploads/images.json") return { id: "img_holly" };
    if (call.method === "POST" && call.path === "/shops/7/products.json") {
      const title = (call.body as { title?: string }).title;
      return { id: "prod_holly", title };
    }
    throw new Error(`unexpected ${call.method} ${call.path}`);
  });

  await withNoLiveFetch(async () => {
    const result = await submitCleanDesigns([row], {
      root,
      blankId: "blueprint_80",
      blueprintId: 80,
      client,
    });
    assert.deepEqual(result.created, ["Desk · Christmas · Holly sprig"]);
    assert.deepEqual(result.left, []);
    assert.equal(result.scope, "printify-unpublished");
  });

  const posts = calls.filter((call) => call.method === "POST" && call.path === "/shops/7/products.json");
  assert.equal(posts.length, 1);
  const payload = posts[0]?.body as {
    title?: string;
    blueprint_id?: number;
    print_provider_id?: number;
    visible?: boolean;
    variants?: { id?: number; price?: number; is_enabled?: boolean }[];
    print_areas?: { variant_ids?: number[]; placeholders?: { position?: string; images?: { id?: string }[] }[] }[];
  };
  assert.equal(payload.title, "Desk · Christmas · Holly sprig");
  assert.equal(payload.blueprint_id, 80);
  assert.equal(payload.print_provider_id, 3);
  assert.equal(payload.visible, false);
  assert.equal(payload.variants?.[0]?.id, 44001);
  assert.equal(payload.variants?.[0]?.price, 1283);
  assert.equal(payload.variants?.[0]?.is_enabled, true);
  assert.deepEqual(payload.print_areas?.[0]?.variant_ids, [44001]);
  assert.equal(payload.print_areas?.[0]?.placeholders?.[0]?.position, "front");
  assert.equal(payload.print_areas?.[0]?.placeholders?.[0]?.images?.[0]?.id, "img_holly");
  assert.equal(calls.some((call) => call.method === "PUT" || call.method === "DELETE"), false);
  assert.equal(calls.some((call) => /publish|etsy|shopify/i.test(call.path)), false);
  assert.equal(JSON.stringify(calls).includes(SECRET), false);
  assert.equal(existsSync(path.join(root, "public", "catalog")), false);
});

test("a catalog page for Gildan 2400 matches blueprint 80 and one in-stock default", async () => {
  const root = await hollyDesk();
  const row = holly("blueprint_80");
  const { calls, client } = clientFor((call) => {
    if (call.path === "/shops.json") return [{ id: 7, title: "Fernora", sales_channel: "disconnected" }];
    if (call.path.startsWith("/shops/7/products.json?")) return { current_page: 1, last_page: 1, data: [] };
    if (call.path === "/catalog/blueprints/80/print_providers.json") {
      return [
        { id: 41, title: "Stitch Co", decoration_methods: ["embroidery"] },
        { id: 3, title: "Marco Fine Arts", decoration_methods: ["dtg"] },
      ];
    }
    if (call.path === "/catalog/blueprints/80/print_providers/41/variants.json") {
      return {
        variants: [
          {
            id: 9,
            title: "White / M",
            placeholders: [{ position: "front", decoration_method: "embroidery" }],
          },
        ],
      };
    }
    if (call.path === "/catalog/blueprints/80/print_providers/3/variants.json") {
      return {
        id: 3,
        title: "Marco Fine Arts",
        variants: [
          {
            id: 11,
            title: "Black / S",
            options: { color: "Black", size: "S" },
            is_available: true,
            placeholders: [{ position: "front", decoration_method: "dtg" }],
          },
          {
            id: 80,
            title: "White / L",
            is_available: false,
            placeholders: [{ position: "front", decoration_method: "dtg" }],
          },
          {
            id: 44080,
            title: "White / M",
            options: { color: "White", size: "M" },
            is_available: true,
            placeholders: [
              { position: "back", decoration_method: "dtg" },
              { position: "front", decoration_method: "dtg", height: 3239, width: 2835 },
            ],
          },
        ],
      };
    }
    if (call.method === "POST" && call.path === "/uploads/images.json") return { id: "img_holly" };
    if (call.method === "POST" && call.path === "/shops/7/products.json") {
      return { id: "prod_sleeve", title: (call.body as { title?: string }).title };
    }
    throw new Error(`unexpected ${call.method} ${call.path}`);
  });

  await withNoLiveFetch(async () => {
    const result = await submitCleanDesigns([row], {
      root,
      blankId: "blueprint_80",
      blueprintId: 80,
      client,
    });
    assert.deepEqual(result.created, ["Desk · Christmas · Holly sprig"]);
    assert.deepEqual(result.left, []);
  });

  const posts = calls.filter((call) => call.method === "POST" && call.path === "/shops/7/products.json");
  assert.equal(posts.length, 1);
  const payload = posts[0]?.body as {
    title?: string;
    blueprint_id?: number;
    print_provider_id?: number;
    visible?: boolean;
    variants?: { id?: number; price?: number; is_enabled?: boolean; is_default?: boolean }[];
    print_areas?: { variant_ids?: number[]; placeholders?: { position?: string }[] }[];
  };
  assert.equal(payload.title, "Desk · Christmas · Holly sprig");
  assert.equal(payload.blueprint_id, 80);
  assert.equal(payload.print_provider_id, 3);
  assert.equal(payload.visible, false);
  assert.equal(payload.variants?.length, 1);
  assert.equal(payload.variants?.[0]?.id, 44080);
  assert.equal(payload.variants?.[0]?.price, DESK_CATALOG_PRICE_CENTS);
  assert.equal(payload.variants?.[0]?.is_enabled, true);
  assert.equal(payload.variants?.[0]?.is_default, true);
  assert.deepEqual(payload.print_areas?.[0]?.variant_ids, [44080]);
  assert.equal(payload.print_areas?.[0]?.placeholders?.[0]?.position, "front");
  assert.equal(calls.some((call) => call.path.includes("/print_providers/41/")), false);
  assert.equal(calls.some((call) => call.method === "PUT" || call.method === "DELETE"), false);
  assert.equal(calls.some((call) => /publish|etsy|shopify/i.test(call.path)), false);
  assert.equal(existsSync(path.join(root, "public", "catalog")), false);
});

test("a product already on Printify is left unchanged", async () => {
  const root = await hollyDesk();
  const row = holly("blueprint_80");
  const { calls, client } = clientFor((call) => {
    if (call.path === "/catalog/blueprints/80/print_providers.json") return [{ id: 3, title: "DTG" }];
    if (call.path.endsWith("/variants.json")) {
      return { variants: [{ id: 44001, cost: 1283, placeholders: [{ position: "front" }] }] };
    }
    if (call.path === "/shops.json") return [{ id: 7, title: "Fernora" }];
    if (call.path.startsWith("/shops/7/products.json")) {
      return { current_page: 1, last_page: 1, data: [{ id: "prod_old", title: "Desk · Christmas · Holly sprig" }] };
    }
    throw new Error(`unexpected ${call.method} ${call.path}`);
  });
  await withNoLiveFetch(async () => {
    const result = await submitCleanDesigns([row], { root, blankId: "blueprint_80", blueprintId: 80, client });
    assert.deepEqual(result.created, []);
    assert.deepEqual(result.left, ["Desk · Christmas · Holly sprig"]);
  });
  assert.equal(calls.some((call) => call.method === "POST" || call.method === "PUT" || call.method === "DELETE"), false);
});

test("a selected product with no variant creates nothing and says so in one sentence", async () => {
  const root = await hollyDesk();
  const row = holly("blueprint_80");
  const { calls, client } = clientFor((call) => {
    if (call.path.endsWith("/print_providers.json")) return [{ id: 3, title: "DTG" }];
    if (call.path.endsWith("/variants.json")) return { variants: [{ id: 1, title: "White" }] };
    throw new Error(`unexpected ${call.method} ${call.path}`);
  });
  await withNoLiveFetch(async () => {
    await assert.rejects(
      () => submitCleanDesigns([row], { root, blankId: "blueprint_80", blueprintId: 80, client }),
      (error: Error) => {
        assert.equal(error.message, MISSING_DESK_VARIANT);
        return true;
      },
    );
  });
  assert.equal(calls.some((call) => call.method !== "GET"), false);
  assert.equal(calls.some((call) => call.path.includes("/shops/")), false);

  const quiet = clientFor(() => {
    throw new Error("Printify was called");
  });
  await withNoLiveFetch(async () => {
    await assert.rejects(
      () =>
        submitCleanDesigns(
          [
            {
              id: "christmas-holly-sprig",
              title: "Holly sprig",
              themeLabel: "Christmas",
              blankId: "uploaded-photo",
              prompt: "A sprig of holly",
            },
          ],
          { root, blankId: "uploaded-photo", client: quiet.client },
        ),
      (error: Error) => {
        assert.equal(error.message, MISSING_DESK_VARIANT);
        return true;
      },
    );
  });
  assert.equal(quiet.calls.length, 0);
});

test("a blank the shop already sells still creates an unpublished Desk product", async () => {
  const root = await hollyDesk();
  const row = holly("live_poster");
  const { calls, client } = clientFor((call) => {
    if (call.path.includes("/catalog/")) throw new Error("catalog lookup");
    if (call.path === "/shops.json") return [{ id: 7, title: "Fernora" }];
    if (call.path.startsWith("/shops/7/products.json?")) return { current_page: 1, last_page: 1, data: [] };
    if (call.method === "POST" && call.path === "/uploads/images.json") return { id: "img_poster" };
    if (call.method === "POST" && call.path === "/shops/7/products.json") {
      return { id: "prod_poster", title: (call.body as { title?: string }).title };
    }
    throw new Error(`unexpected ${call.method} ${call.path}`);
  });
  await withNoLiveFetch(async () => {
    const result = await submitCleanDesigns([row], { root, client });
    assert.deepEqual(result.created, ["Desk · Christmas · Holly sprig"]);
  });
  const payload = calls.find((call) => call.method === "POST" && call.path === "/shops/7/products.json")?.body as {
    blueprint_id?: number;
    print_provider_id?: number;
    visible?: boolean;
    variants?: { id?: number }[];
  };
  assert.equal(payload.blueprint_id, 282);
  assert.equal(payload.print_provider_id, 99);
  assert.equal(payload.visible, false);
  assert.equal(payload.variants?.[0]?.id, 43138);
});

test("submit does not print a Pollinations key or write the shop catalog", () => {
  const files = ["desk-blank.ts", "desk-printify-create.ts", "desk-submit.ts"].map((name) =>
    readFileSync(new URL(`./${name}`, import.meta.url), "utf8"),
  );
  for (const source of files) {
    assert.doesNotMatch(source, /pollinations/i);
    assert.doesNotMatch(source, /writeFile/);
    assert.doesNotMatch(source, /public\/catalog/);
    assert.doesNotMatch(source, /publish\.json/);
    assert.doesNotMatch(source, /etsy|shopify/i);
  }
  const route = readFileSync(new URL("../app/api/prints/row/route.ts", import.meta.url), "utf8");
  const submitAt = route.indexOf('if (action === "submit")');
  assert.ok(submitAt > 0);
  assert.equal(route.slice(submitAt).includes("pollinationsApiKey"), false);
  const testSource = readFileSync(new URL("./desk-blank.test.ts", import.meta.url), "utf8");
  assert.doesNotMatch(testSource, /await fetch\(/);
  assert.doesNotMatch(testSource, /api\.printify\.com/);
});
