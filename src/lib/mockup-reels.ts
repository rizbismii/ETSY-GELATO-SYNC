import { explainMetaConnectError } from "./meta-connect-error.ts";
import { MISSING_REEL_SENTENCE, readDeskClip } from "./mockup-video.ts";

const GRAPH = "https://graph.facebook.com/v21.0";

type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

type MetaJson = Record<string, unknown> & {
  error?: { message?: string; error_user_msg?: string; code?: number; error_subcode?: number };
  data?: Array<{ id?: string; access_token?: string; instagram_business_account?: { id?: string } }>;
};

/**
 * Sends one desk mp4 to Facebook and Instagram reels.
 * Call this only after the person presses the button on the card.
 */
export async function prepareDesignReel(input: {
  designId: string;
  blankId: string;
  token: string;
  pageId?: string;
  instagramUserId?: string;
  caption?: string;
  root?: string;
  fetchImpl?: FetchLike;
  wait?: (ms: number) => Promise<void>;
}) {
  const root = input.root ?? process.cwd();
  const clip = await readDeskClip(root, input.designId);
  const token = input.token.trim();
  if (!token || clip?.kind !== "mp4" || !clip.bytes.byteLength) throw new Error(MISSING_REEL_SENTENCE);
  const fetchImpl = input.fetchImpl ?? fetch;
  const wait = input.wait ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const caption = (input.caption || "Fernora desk mockup").slice(0, 200);

  let pageId = (input.pageId || "").trim();
  let instagramUserId = (input.instagramUserId || "").trim();
  let pageToken = token;
  if (!pageId || !instagramUserId) {
    const accounts = await metaJson(fetchImpl, "/me/accounts", token, {
      search: { fields: "id,access_token,instagram_business_account", limit: "25" },
    });
    const pages = accounts.data || [];
    const page = pages.find((row) => row.id === pageId) || pages[0];
    pageId = pageId || page?.id || "";
    if (page?.access_token) pageToken = page.access_token;
    instagramUserId = instagramUserId || page?.instagram_business_account?.id || "";
  } else {
    const page = await metaJson(fetchImpl, `/${pageId}`, token, {
      search: { fields: "access_token,instagram_business_account" },
    });
    if (typeof page.access_token === "string" && page.access_token) pageToken = page.access_token;
    const linked = page.instagram_business_account as { id?: string } | undefined;
    if (linked?.id) instagramUserId = linked.id || instagramUserId;
  }
  if (!pageId || !instagramUserId) throw new Error("Save a Facebook Page and Instagram professional id on Ads first.");

  const started = await metaJson(fetchImpl, `/${pageId}/video_reels`, pageToken, {
    json: { upload_phase: "start" },
  });
  const videoId = String(started.video_id || "");
  const uploadUrl = String(started.upload_url || "");
  if (!videoId || !uploadUrl) throw new Error("Facebook did not start a reel upload.");
  await metaUpload(fetchImpl, uploadUrl, pageToken, clip.bytes);
  await metaJson(fetchImpl, `/${pageId}/video_reels`, pageToken, {
    json: {
      upload_phase: "finish",
      video_id: videoId,
      video_state: "PUBLISHED",
      description: caption,
    },
  });

  const container = await metaJson(fetchImpl, `/${instagramUserId}/media`, token, {
    json: { media_type: "REELS", upload_type: "resumable", caption },
  });
  const containerId = String(container.id || "");
  const uri = String(container.uri || "");
  if (!containerId || !uri) throw new Error("Instagram did not start a reel upload.");
  await metaUpload(fetchImpl, uri, token, clip.bytes);
  let status = "";
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const polled = await metaJson(fetchImpl, `/${containerId}`, token, { search: { fields: "status_code" } });
    status = String(polled.status_code || "");
    if (status === "FINISHED" || status === "ERROR" || status === "EXPIRED") break;
    await wait(250);
  }
  if (status !== "FINISHED") throw new Error("Instagram did not finish the reel upload.");
  const published = await metaJson(fetchImpl, `/${instagramUserId}/media_publish`, token, {
    json: { creation_id: containerId },
  });
  return {
    facebookVideoId: videoId,
    instagramId: String(published.id || containerId),
    posted: true as const,
  };
}

async function metaJson(
  fetchImpl: FetchLike,
  path: string,
  token: string,
  init?: { search?: Record<string, string>; json?: Record<string, string> },
) {
  const url = new URL(path.startsWith("http") ? path : `${GRAPH}${path.startsWith("/") ? path : `/${path}`}`);
  if (url.protocol !== "https:" || !url.hostname.endsWith("facebook.com")) throw new Error("Meta returned an unexpected address.");
  url.searchParams.set("access_token", token);
  for (const [key, value] of Object.entries(init?.search || {})) url.searchParams.set(key, value);
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: init?.json ? "POST" : "GET",
      headers: init?.json ? { "Content-Type": "application/json" } : undefined,
      body: init?.json ? JSON.stringify(init.json) : undefined,
    });
  } catch {
    throw new Error("Meta did not answer.");
  }
  return readMeta(response, token);
}

async function metaUpload(fetchImpl: FetchLike, uploadUrl: string, token: string, bytes: Uint8Array) {
  const url = new URL(uploadUrl);
  if (url.protocol !== "https:" || url.hostname !== "rupload.facebook.com") {
    throw new Error("Meta returned an unexpected upload address.");
  }
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `OAuth ${token}`,
        offset: "0",
        file_size: String(bytes.byteLength),
        "Content-Type": "application/octet-stream",
      },
      body: Buffer.from(bytes),
    });
  } catch {
    throw new Error("Meta did not answer.");
  }
  await readMeta(response, token);
}

function safeMetaMessage(message: string, token: string) {
  const cleaned = message.replace(/access_token=[^&\s]+/gi, "access_token=redacted");
  return token ? cleaned.split(token).join("redacted") : cleaned;
}

async function readMeta(response: Response, token: string) {
  const text = await response.text();
  let json: MetaJson = {};
  if (text) {
    try {
      json = JSON.parse(text) as MetaJson;
    } catch {
      json = {};
    }
  }
  if (!response.ok || json.error) {
    const message = explainMetaConnectError(
      json.error?.error_user_msg || json.error?.message,
      json.error?.code,
      json.error?.error_subcode,
    );
    throw new Error(safeMetaMessage(message, token));
  }
  return json;
}
