import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MISSING_IMAGE_KEY } from "./print-row-designs.ts";
import {
  POLLINATIONS_EDIT_ENDPOINT,
  POLLINATIONS_EDIT_MODEL,
  POLLINATIONS_IMAGE_ENDPOINT,
  POLLINATIONS_IMAGE_MODEL,
  generatePollinationsImage,
} from "./pollinations-image.ts";

const KEY = "desk-test-key";
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

type Call = { url: string; init?: RequestInit };

function recorded(handler: (url: string, init: RequestInit | undefined, calls: Call[]) => Response) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init, calls);
  };
  return { calls, fetchImpl };
}

test("image generation uses the Pollinations API and a bearer key", async () => {
  assert.equal(POLLINATIONS_IMAGE_ENDPOINT, "https://gen.pollinations.ai/v1/images/generations");
  assert.equal(POLLINATIONS_EDIT_ENDPOINT, "https://gen.pollinations.ai/v1/images/edits");
  assert.equal(POLLINATIONS_IMAGE_MODEL, "black-forest-labs/flux.1-schnell");
  assert.equal(POLLINATIONS_EDIT_MODEL, "black-forest-labs/flux.1-kontext-pro");
  assert.doesNotMatch(POLLINATIONS_IMAGE_MODEL, /openai|video|veo|hotshot/i);
  assert.doesNotMatch(POLLINATIONS_EDIT_MODEL, /openai|video|veo|hotshot/i);

  const { calls, fetchImpl } = recorded(() =>
    Response.json({ data: [{ b64_json: TINY_PNG.toString("base64") }] }),
  );
  const bytes = await generatePollinationsImage({
    prompt: "  a silver fern  ",
    apiKey: KEY,
    fetchImpl,
  });
  assert.deepEqual(bytes, new Uint8Array(TINY_PNG));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, POLLINATIONS_IMAGE_ENDPOINT);
  assert.doesNotMatch(calls[0].url, /openai|key=/i);
  assert.doesNotMatch(calls[0].url, new RegExp(KEY));
  const headers = calls[0].init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, `Bearer ${KEY}`);
  const body = JSON.parse(String(calls[0].init?.body)) as Record<string, unknown>;
  assert.equal(body.prompt, "a silver fern");
  assert.equal(body.model, POLLINATIONS_IMAGE_MODEL);
  assert.equal(body.size, "1024x1024");
  assert.equal(body.n, 1);
  assert.equal(body.response_format, "b64_json");
  assert.equal(body.image, undefined);
  assert.equal(body.output_format, undefined);
  assert.doesNotMatch(String(calls[0].init?.body), new RegExp(KEY));
});

test("an edit sends the current design to Pollinations and not the product photo url", async () => {
  const { calls, fetchImpl } = recorded(() =>
    Response.json({ data: [{ b64_json: TINY_PNG.toString("base64") }] }),
  );
  await generatePollinationsImage({
    prompt: "larger fern",
    apiKey: KEY,
    reference: new Uint8Array(TINY_PNG),
    fetchImpl,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, POLLINATIONS_EDIT_ENDPOINT);
  assert.doesNotMatch(calls[0].url, new RegExp(KEY));
  const headers = calls[0].init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, `Bearer ${KEY}`);
  assert.equal(headers["Content-Type"], undefined);
  const form = calls[0].init?.body as FormData;
  assert.equal(form.get("model"), POLLINATIONS_EDIT_MODEL);
  assert.equal(form.get("prompt"), "larger fern");
  assert.equal(form.get("response_format"), "b64_json");
  assert.ok(form.get("image") instanceof Blob);
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") assert.doesNotMatch(value, new RegExp(KEY));
    assert.notEqual(name, "openaiApiKey");
  }
});

test("a stored image url is fetched without the Pollinations key", async () => {
  const { calls, fetchImpl } = recorded((url) => {
    if (url.startsWith("https://media.pollinations.ai/")) return new Response(TINY_PNG, { status: 200 });
    return Response.json({ data: [{ url: "https://media.pollinations.ai/fern.png" }] });
  });
  const bytes = await generatePollinationsImage({ prompt: "fern", apiKey: KEY, fetchImpl });
  assert.deepEqual(bytes, new Uint8Array(TINY_PNG));
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, "https://media.pollinations.ai/fern.png");
  assert.equal(calls[1].init, undefined);
  assert.doesNotMatch(calls[1].url, new RegExp(KEY));
});

test("a media url that contains the key is not fetched", async () => {
  const { calls, fetchImpl } = recorded(() =>
    Response.json({ data: [{ url: `https://media.pollinations.ai/fern.png?token=${KEY}` }] }),
  );
  await assert.rejects(
    () => generatePollinationsImage({ prompt: "fern", apiKey: KEY, fetchImpl }),
    /returned no file/,
  );
  assert.equal(calls.length, 1);
});

test("a missing key is refused before any request", async () => {
  let called = false;
  await assert.rejects(
    () =>
      generatePollinationsImage({
        prompt: "fern",
        fetchImpl: async () => {
          called = true;
          throw new Error("live Pollinations");
        },
      }),
    new RegExp(MISSING_IMAGE_KEY),
  );
  assert.equal(called, false);
});

test("an error does not include the key, and video or gif bytes are refused", async () => {
  const denied = recorded(() =>
    Response.json({ error: { message: `rejected ${KEY}` } }, { status: 401 }),
  );
  await assert.rejects(
    () => generatePollinationsImage({ prompt: "fern", apiKey: KEY, fetchImpl: denied.fetchImpl }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /rejected/);
      assert.doesNotMatch(error.message, new RegExp(KEY));
      return true;
    },
  );

  const gif = recorded(() =>
    Response.json({ data: [{ b64_json: Buffer.from("GIF89a").toString("base64") }] }),
  );
  await assert.rejects(
    () => generatePollinationsImage({ prompt: "fern", apiKey: KEY, fetchImpl: gif.fetchImpl }),
    /GIF/,
  );

  const video = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]);
  const mp4 = recorded(() => Response.json({ data: [{ b64_json: video.toString("base64") }] }));
  await assert.rejects(
    () => generatePollinationsImage({ prompt: "fern", apiKey: KEY, fetchImpl: mp4.fetchImpl }),
    /video/i,
  );
});

test("the desk stores the Pollinations key the same way as the image key, and does not print it", () => {
  const source = readFileSync(new URL("./pollinations-image.ts", import.meta.url), "utf8");
  const withoutDefault = source.replace("input.fetchImpl ?? fetch", "");
  assert.doesNotMatch(withoutDefault, /\bfetch\s*\(/);
  assert.doesNotMatch(source, /api\.openai\.com/);
  assert.doesNotMatch(source, /console\.(log|info|debug|warn)/);
  const creds = readFileSync(new URL("./credentials.ts", import.meta.url), "utf8");
  assert.match(creds, /process\.env\.POLLINATIONS_API_KEY/);
  assert.match(creds, /disk\.pollinationsApiKey/);
  assert.match(readFileSync(new URL("../../.gitignore", import.meta.url), "utf8"), /^\/data\/credentials\.json$/m);
  const route = readFileSync(new URL("../app/api/prints/row/route.ts", import.meta.url), "utf8");
  assert.match(route, /pollinationsKeySet: Boolean\(creds\.pollinationsApiKey\)/);
  assert.match(route, /patchCredentials\(\{ pollinationsApiKey: pasted \}\)/);
  assert.doesNotMatch(route, /openai/i);
  assert.doesNotMatch(route, /api\.openai\.com/);
  const client = readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8");
  assert.match(client, /pollinationsApiKey: key/);
  assert.doesNotMatch(client, /console\.(log|info|debug)/);
});
