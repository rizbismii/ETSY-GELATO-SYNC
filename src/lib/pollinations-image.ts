import { MISSING_IMAGE_KEY } from "./print-row-designs.ts";

/** Official Pollinations image generation. The key is a Pollinations secret, sent only as a Bearer header. */
export const POLLINATIONS_IMAGE_ENDPOINT = "https://gen.pollinations.ai/v1/images/generations";
export const POLLINATIONS_EDIT_ENDPOINT = "https://gen.pollinations.ai/v1/images/edits";
export const POLLINATIONS_IMAGE_MODEL = "black-forest-labs/flux.1-schnell";
export const POLLINATIONS_EDIT_MODEL = "black-forest-labs/flux.1-kontext-pro";

type ImageFetch = (url: string, init?: RequestInit) => Promise<Response>;

type ImageRow = { b64_json?: string; url?: string };

/**
 * Ask Pollinations for one still image.
 * A reference image uses the edits endpoint. Text-only generation does not send the product photo.
 */
export async function generatePollinationsImage(input: {
  prompt: string;
  apiKey?: string;
  reference?: Uint8Array;
  fetchImpl?: ImageFetch;
}) {
  const prompt = input.prompt.trim();
  if (!prompt) throw new Error("Write a prompt for this design");
  const apiKey = input.apiKey?.trim() || "";
  if (!apiKey) throw new Error(MISSING_IMAGE_KEY);
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = input.reference?.byteLength
    ? await postEdit(fetchImpl, prompt, apiKey, input.reference)
    : await postGenerate(fetchImpl, prompt, apiKey);
  return readImage(response, apiKey, fetchImpl);
}

async function postGenerate(fetchImpl: ImageFetch, prompt: string, apiKey: string) {
  return fetchImpl(POLLINATIONS_IMAGE_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt,
      model: POLLINATIONS_IMAGE_MODEL,
      n: 1,
      size: "1024x1024",
      response_format: "b64_json",
    }),
  });
}

async function postEdit(fetchImpl: ImageFetch, prompt: string, apiKey: string, reference: Uint8Array) {
  const type = imageType(reference);
  const form = new FormData();
  form.set("prompt", prompt);
  form.set("model", POLLINATIONS_EDIT_MODEL);
  form.set("n", "1");
  form.set("size", "1024x1024");
  form.set("response_format", "b64_json");
  form.append(
    "image",
    new Blob([Buffer.from(reference)], { type }),
    type === "image/jpeg" ? "reference.jpg" : type === "image/webp" ? "reference.webp" : "reference.png",
  );
  return fetchImpl(POLLINATIONS_EDIT_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
}

async function readImage(response: Response, apiKey: string, fetchImpl: ImageFetch) {
  const raw = await response.text();
  if (!response.ok) throw new Error(failure(response.status, raw, apiKey));
  let json: { data?: ImageRow[]; error?: { message?: string } | string };
  try {
    json = JSON.parse(raw) as { data?: ImageRow[]; error?: { message?: string } | string };
  } catch {
    throw new Error("Pollinations image API returned no file");
  }
  if (json.error) throw new Error(failure(response.status, raw, apiKey));
  const row = json.data?.[0];
  if (row?.b64_json) return assertStillImage(new Uint8Array(Buffer.from(row.b64_json, "base64")));
  if (row?.url) {
    if (row.url.includes(apiKey)) throw new Error("Pollinations image API returned no file");
    const downloaded = await fetchImpl(row.url);
    if (!downloaded.ok) throw new Error("Pollinations image API returned no file");
    return assertStillImage(new Uint8Array(await downloaded.arrayBuffer()));
  }
  throw new Error("Pollinations image API returned no file");
}

function failure(status: number, raw: string, apiKey: string) {
  let detail = "";
  try {
    const json = JSON.parse(raw) as { error?: { message?: string } | string };
    detail = typeof json.error === "string" ? json.error : json.error?.message || "";
  } catch {
    detail = raw.slice(0, 180);
  }
  detail = detail.split(apiKey).join("").trim();
  if (!detail) return `Pollinations image ${status}`;
  return detail;
}

function assertStillImage(bytes: Uint8Array) {
  if (
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    throw new Error("Pollinations returned video. This desk saves a PNG.");
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    throw new Error("Pollinations returned a GIF. This desk saves a PNG.");
  }
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const webp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (!png && !jpeg && !webp) throw new Error("Pollinations image API returned no file");
  return bytes;
}

function imageType(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return "image/png";
}
