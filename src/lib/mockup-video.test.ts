import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { writeDeskDesignImage } from "./daily-batch-desk.ts";
import { submitCleanDesigns } from "./desk-submit.ts";
import { prepareDesignReel } from "./mockup-reels.ts";
import {
  MISSING_REEL_SENTENCE,
  ffmpegCommand,
  ffmpegZoompanFilter,
  makeCardMockupVideo,
  makePromptMockupVideo,
  motionFromPrompt,
  mp4Download,
  readDeskClip,
  resolveDeskVideo,
  writeMockupClip,
  type FfmpegRunner,
} from "./mockup-video.ts";
import { printRowCheckedRows } from "./print-row.ts";
import { printRowMockupName } from "./print-row-designs.ts";

const ftyp = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

const png = async (red: number) =>
  new Uint8Array(
    await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: red, g: 40, b: 50 } },
    })
      .png()
      .toBuffer(),
  );

function ffmpegOnPath() {
  return new Promise<boolean>((resolve) => {
    execFile("which", ["ffmpeg"], (error) => resolve(!error));
  });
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

test("windows uses the installed ffmpeg when that file is present, and PATH otherwise", () => {
  assert.equal(ffmpegCommand(() => false), "ffmpeg");
  assert.equal(
    ffmpegCommand((file) => file === "C:\\ffmpeg\\bin\\ffmpeg.exe"),
    "C:\\ffmpeg\\bin\\ffmpeg.exe",
  );
});

test("a prompt sets the move and is not copied into the ffmpeg filter", () => {
  const zoomOut = motionFromPrompt("pull back to the left");
  const zoomIn = motionFromPrompt("slow zoom in on the right and down");
  assert.equal(zoomOut.direction, "out");
  assert.equal(zoomOut.originX, 0.3);
  assert.equal(zoomIn.direction, "in");
  assert.equal(zoomIn.seconds, 4);
  assert.equal(zoomIn.originX, 0.7);
  assert.equal(zoomIn.originY, 0.7);
  const hostile = "zoom in; rm -rf / $(reboot)";
  const filter = ffmpegZoompanFilter(motionFromPrompt(hostile));
  assert.match(filter, /zoompan/);
  assert.match(filter, /flags=lanczos/);
  assert.match(filter, /s=1080x1920/);
  assert.doesNotMatch(filter, /540x960|720:1280/);
  assert.doesNotMatch(filter, /rm -rf|reboot|\$\(/);
  assert.equal(MISSING_REEL_SENTENCE, "Save a Meta access token on Ads and a mockup video on this card first.");
  assert.equal(MISSING_REEL_SENTENCE.split(".").filter(Boolean).length, 1);
});

test("a stubbed ffmpeg saves an mp4 from the full-resolution design and leaves the catalog", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-video-"));
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  const catalogFile = path.join(catalog, "print-poster.png");
  await writeFile(catalogFile, "keep-catalog");
  const designId = "christmas-holly-sprig";
  const design = new Uint8Array(
    await sharp({
      create: { width: 640, height: 960, channels: 3, background: { r: 20, g: 40, b: 50 } },
    })
      .png()
      .toBuffer(),
  );
  const mockup = await png(200);
  const dir = path.join(root, "data", "daily-batch");
  await writeDeskDesignImage(dir, designId, design, "png");
  await writeFile(path.join(dir, printRowMockupName(designId, "live_poster")), mockup);
  let seen = Buffer.alloc(0);
  const ffmpeg: FfmpegRunner = async ({ inputPath, outputPath, filter }) => {
    seen = await readFile(inputPath);
    assert.match(filter, /flags=lanczos/);
    assert.match(filter, /s=1080x1920/);
    assert.doesNotMatch(filter, /holly|prompt/i);
    await writeFile(outputPath, ftyp);
  };
  await withNoLiveFetch(async () => {
    const saved = await makeCardMockupVideo({
      designId,
      blankId: "live_poster",
      root,
      ffmpeg,
    });
    assert.equal(saved.publish, false);
    assert.equal(saved.scope, "desk");
    assert.equal(saved.kind, "mp4");
    assert.equal(saved.file, `${designId}.mp4`);
  });
  assert.deepEqual(seen, Buffer.from(design));
  assert.notDeepEqual(seen, Buffer.from(mockup));
  const clip = await readDeskClip(root, designId);
  assert.equal(clip?.kind, "mp4");
  assert.equal(clip?.bytes[4], 0x66);
  assert.equal(resolveDeskVideo(root, `${designId}.mp4`).includes(`${path.sep}data${path.sep}daily-batch${path.sep}videos${path.sep}`), true);
  assert.equal(existsSync(path.join(root, "public", "daily-batch")), false);
  assert.equal(existsSync(path.join(catalog, `${designId}.mp4`)), false);
  assert.equal(await readFile(catalogFile, "utf8"), "keep-catalog");
  await assert.rejects(() => readDeskClip(root, "../public/catalog/print-poster"), /Unknown video/);
});

test("a missing ffmpeg writes a frame sequence the desk can play", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-frames-"));
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  await writeFile(path.join(catalog, "print-poster.png"), "keep-catalog");
  const still = await png(80);
  const missing: FfmpegRunner = async () => {
    const error = new Error("spawn ffmpeg ENOENT") as NodeJS.ErrnoException;
    error.code = "ENOENT";
    throw error;
  };
  await withNoLiveFetch(async () => {
    const saved = await writeMockupClip({
      still,
      prompt: "zoom out",
      root,
      baseName: "prompt-abcdef12",
      ffmpeg: missing,
    });
    assert.equal(saved.kind, "frames");
    assert.equal(saved.publish, false);
    const forced = await makePromptMockupVideo({
      still,
      prompt: "pan right",
      root,
      id: "prompt-abcde012",
      ffmpeg: null,
    });
    assert.equal(forced.kind, "frames");
  });
  const clip = await readDeskClip(root, "prompt-abcdef12");
  assert.equal(clip?.type, "application/json");
  const body = JSON.parse(Buffer.from(clip?.bytes || []).toString("utf8")) as {
    kind?: string;
    fps?: number;
    width?: number;
    height?: number;
    frames?: string[];
  };
  assert.equal(body.kind, "frames");
  assert.equal(body.fps, 4);
  assert.equal(body.width, 1080);
  assert.equal(body.height, 1920);
  assert.equal(body.frames?.length, 8);
  const frame = await sharp(Buffer.from(body.frames?.[0] || "", "base64")).metadata();
  assert.equal(frame.width, 1080);
  assert.equal(frame.height, 1920);
  assert.ok(clip);
  assert.equal(mp4Download(clip), null);
  assert.equal(existsSync(resolveDeskVideo(root, "prompt-abcdef12.mp4")), false);
  assert.equal(await readFile(path.join(catalog, "print-poster.png"), "utf8"), "keep-catalog");
  await assert.rejects(
    () => makePromptMockupVideo({ still: ftyp, prompt: "zoom in", root, ffmpeg: null }),
    /PNG, JPEG, or WebP/,
  );
  await assert.rejects(
    () => makePromptMockupVideo({ still, prompt: "   ", root, ffmpeg: null }),
    /Add a prompt/,
  );
});

test("reels use a stubbed Meta client and one sentence when the token or video is missing", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-reels-"));
  const designId = "christmas-holly-sprig";
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    throw new Error("live fetch");
  };
  await assert.rejects(
    () =>
      prepareDesignReel({
        designId,
        blankId: "live_poster",
        root,
        token: "",
        fetchImpl,
      }),
    (error: Error) => {
      assert.equal(error.message, MISSING_REEL_SENTENCE);
      return true;
    },
  );
  await assert.rejects(
    () =>
      prepareDesignReel({
        designId,
        blankId: "live_poster",
        root,
        token: "meta-test-token",
        pageId: "111",
        instagramUserId: "222",
        fetchImpl,
      }),
    (error: Error) => {
      assert.equal(error.message, MISSING_REEL_SENTENCE);
      return true;
    },
  );
  assert.equal(calls, 0);
  await writeMockupClip({
    still: await png(9),
    prompt: "zoom in",
    root,
    baseName: designId,
    ffmpeg: null,
  });
  await assert.rejects(
    () =>
      prepareDesignReel({
        designId,
        blankId: "live_poster",
        root,
        token: "meta-test-token",
        fetchImpl,
      }),
    (error: Error) => {
      assert.equal(error.message, MISSING_REEL_SENTENCE);
      return true;
    },
  );
  assert.equal(calls, 0);

  await writeFile(resolveDeskVideo(root, `${designId}.mp4`), ftyp);
  const seen: { host: string; method: string; json: Record<string, string> | null; size: number }[] = [];
  const scripted = async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const json = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, string>) : null;
    const size = init?.body instanceof Uint8Array ? init.body.byteLength : -1;
    seen.push({ host: url.host, method: init?.method || "GET", json, size });
    if (url.host === "graph.facebook.com" && url.pathname === "/v21.0/111" && !json) {
      return Response.json({ access_token: "page-token", instagram_business_account: { id: "222" } });
    }
    if (url.pathname === "/v21.0/111/video_reels" && json?.upload_phase === "start") {
      return Response.json({ video_id: "v1", upload_url: "https://rupload.facebook.com/video-upload/v1" });
    }
    if (url.host === "rupload.facebook.com" && url.pathname === "/video-upload/v1") {
      assert.equal(size, ftyp.length);
      return Response.json({ success: true });
    }
    if (url.pathname === "/v21.0/111/video_reels" && json?.upload_phase === "finish") {
      assert.equal(json.video_state, "PUBLISHED");
      return Response.json({ success: true });
    }
    if (url.pathname === "/v21.0/222/media" && json?.upload_type === "resumable") {
      assert.equal(json.media_type, "REELS");
      return Response.json({ id: "c1", uri: "https://rupload.facebook.com/ig-api-upload/v21.0/c1" });
    }
    if (url.host === "rupload.facebook.com" && url.pathname.includes("/c1")) {
      return Response.json({ success: true });
    }
    if (url.pathname === "/v21.0/c1") return Response.json({ status_code: "FINISHED" });
    if (url.pathname === "/v21.0/222/media_publish") return Response.json({ id: "ig-media-1" });
    throw new Error(`unexpected ${url.host}${url.pathname}`);
  };
  const posted = await prepareDesignReel({
    designId,
    blankId: "live_poster",
    root,
    token: "meta-test-token",
    pageId: "111",
    instagramUserId: "222",
    caption: "Holly sprig",
    fetchImpl: scripted,
    wait: async () => {},
  });
  assert.equal(posted.posted, true);
  assert.equal(posted.facebookVideoId, "v1");
  assert.equal(posted.instagramId, "ig-media-1");
  assert.deepEqual(
    [...new Set(seen.map((call) => call.host))].sort(),
    ["graph.facebook.com", "rupload.facebook.com"],
  );
  assert.equal(seen.some((call) => call.json?.upload_phase === "finish" && call.json.video_state === "PUBLISHED"), true);
  assert.equal(seen.some((call) => call.json?.creation_id === "c1"), true);
});

test("submit still sends the still image as one unpublished Desk product", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "fernora-still-"));
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  const catalogFile = path.join(catalog, "print-poster.png");
  await writeFile(catalogFile, "keep-catalog");
  const still = await png(12);
  const dir = path.join(root, "data", "daily-batch");
  await writeDeskDesignImage(dir, "christmas-holly-sprig", still, "png");
  await mkdir(path.join(dir, "videos"), { recursive: true });
  await writeFile(path.join(dir, "videos", "christmas-holly-sprig.mp4"), ftyp);
  await writeFile(path.join(dir, "christmas-holly-sprig.mp4"), ftyp);
  const [row] = printRowCheckedRows("christmas", "live_poster", ["christmas-holly-sprig"]);
  const uploads: { file_name?: string; contents?: string }[] = [];
  const calls: { path: string; method: string; body?: { visible?: boolean; title?: string } }[] = [];
  const client = {
    async request<T>(requestPath: string, init?: { method?: string; body?: object }): Promise<T> {
      const method = init?.method || "GET";
      const body = init?.body as { file_name?: string; contents?: string; visible?: boolean; title?: string } | undefined;
      calls.push({ path: requestPath, method, body });
      if (requestPath.includes("/catalog/") || requestPath.includes("publish")) throw new Error(`unexpected ${requestPath}`);
      if (requestPath === "/shops.json") return [{ id: 7, title: "Fernora" }] as T;
      if (requestPath.startsWith("/shops/7/products.json?")) return { current_page: 1, last_page: 1, data: [] } as T;
      if (method === "POST" && requestPath === "/uploads/images.json") {
        uploads.push({ file_name: body?.file_name, contents: body?.contents });
        return { id: "img_still" } as T;
      }
      if (method === "POST" && requestPath === "/shops/7/products.json") {
        return { id: "prod_still", title: body?.title } as T;
      }
      throw new Error(`unexpected ${method} ${requestPath}`);
    },
  };
  await withNoLiveFetch(async () => {
    const result = await submitCleanDesigns([row], { root, client });
    assert.equal(result.created.length, 1);
    assert.match(result.created[0] || "", /^Desk · /);
    assert.equal(result.scope, "printify-unpublished");
  });
  assert.equal(uploads.length, 1);
  assert.match(uploads[0]?.file_name || "", /\.png$/);
  assert.deepEqual(Buffer.from(uploads[0]?.contents || "", "base64"), Buffer.from(still));
  assert.notDeepEqual(Buffer.from(uploads[0]?.contents || "", "base64"), ftyp);
  const created = calls.find((call) => call.method === "POST" && call.path === "/shops/7/products.json");
  assert.equal(created?.body?.visible, false);
  assert.match(created?.body?.title || "", /^Desk · /);
  assert.equal(await readFile(catalogFile, "utf8"), "keep-catalog");
  assert.equal(calls.some((call) => /video|mp4|facebook|pollinations/i.test(call.path)), false);
});

test("the prints page reviews a clip on the card and does not post reels by itself", () => {
  const client = readFileSync(new URL("../app/prints/prints-client.tsx", import.meta.url), "utf8");
  const videoRoute = readFileSync(new URL("../app/api/prints/row/video/route.ts", import.meta.url), "utf8");
  const reelsRoute = readFileSync(new URL("../app/api/prints/row/reels/route.ts", import.meta.url), "utf8");
  const videoLib = readFileSync(new URL("./mockup-video.ts", import.meta.url), "utf8");
  const reelsLib = readFileSync(new URL("./mockup-reels.ts", import.meta.url), "utf8");
  const submit = readFileSync(new URL("./desk-submit.ts", import.meta.url), "utf8");
  const row = readFileSync(new URL("../app/api/prints/row/route.ts", import.meta.url), "utf8");
  assert.match(client, /Make mockup video/);
  assert.match(client, /Prepare for reels/);
  assert.match(client, /<video/);
  assert.match(client, /Download/);
  assert.match(client, /download=\{`\$\{clip\.id\}\.mp4`\}/);
  assert.match(client, /download=\{`\$\{id\}\.mp4`\}/);
  assert.match(client, /desk\.videos\[design\.id\] === "mp4"[\s\S]{0,400}Download/);
  assert.match(client, /alt="Chosen still"/);
  assert.match(client, /ffmpeg is not on this machine, so there is no video file to download\./);
  const form = client.slice(client.indexOf(">Mockup video<"), client.indexOf("Submit sends only"));
  const stillAt = form.indexOf('alt="Chosen still"');
  const playerAt = form.indexOf('aria-label="Prompt mockup video"');
  const downloadAt = form.indexOf("Download", playerAt);
  assert.ok(stillAt !== -1 && playerAt > stillAt && downloadAt > playerAt);
  assert.match(client, /Make video/);
  assert.match(videoRoute, /mp4Download/);
  assert.match(videoRoute, /"Content-Type": file\.type/);
  assert.match(videoLib, /type: "video\/mp4"/);
  assert.match(videoRoute, /filename="\$\{file\.filename\}"/);
  assert.doesNotMatch(videoRoute, /frames\.json/);
  assert.match(videoLib, /ffmpegCommand\(\)/);
  assert.match(videoLib, /ffmpeg\.exe/);
  assert.doesNotMatch(client, /from ["']@\/lib\/mockup/);
  assert.match(client, /onClick=\{\(\) => void onReels\(design\.id\)\}/);
  for (const effect of client.split("useEffect(").slice(1)) {
    const end = effect.indexOf("}, [");
    assert.notEqual(end, -1);
    assert.doesNotMatch(effect.slice(0, end), /onReels|row\/reels/);
  }
  assert.match(videoLib, /spawn\(/);
  assert.match(videoLib, /Sharp writes still JPEG frames/);
  assert.doesNotMatch(videoLib, /printify\.com|pollinations|graph\.facebook|api\.openai/i);
  assert.doesNotMatch(videoLib, /\.mp4\(|gif\(|\.webm\(/);
  assert.match(reelsLib, /graph\.facebook\.com/);
  assert.match(reelsLib, /video_state: "PUBLISHED"/);
  assert.match(reelsLib, /media_publish/);
  assert.doesNotMatch(reelsLib, /printify\.com|pollinations/i);
  assert.doesNotMatch(videoRoute, /mockup-reels|graph\.facebook|printify|pollinations/i);
  assert.match(reelsRoute, /prepareDesignReel/);
  assert.match(row, /listCardVideos/);
  assert.doesNotMatch(row, /prepareDesignReel|makeCardMockupVideo/);
  assert.match(submit, /imageBytes: image\.bytes/);
  assert.doesNotMatch(submit, /ffmpeg|frames\.json|prepareDesignReel/i);
  assert.doesNotMatch(readFileSync(new URL("./print-row.ts", import.meta.url), "utf8"), /ffmpeg|createVideo/i);
});

test("ffmpeg encodes an mp4 when the binary is on PATH", { timeout: 20_000 }, async (t) => {
  if (!(await ffmpegOnPath())) {
    t.skip("ffmpeg is not installed");
    return;
  }
  const root = await mkdtemp(path.join(tmpdir(), "fernora-ffmpeg-"));
  const catalog = path.join(root, "public", "catalog");
  await mkdir(catalog, { recursive: true });
  await writeFile(path.join(catalog, "print-poster.png"), "keep-catalog");
  await withNoLiveFetch(async () => {
    const saved = await makePromptMockupVideo({
      still: await png(30),
      prompt: "zoom in",
      root,
      id: "prompt-ff001122",
    });
    assert.equal(saved.kind, "mp4");
    assert.equal(saved.publish, false);
  });
  const clip = await readDeskClip(root, "prompt-ff001122");
  assert.equal(clip?.kind, "mp4");
  assert.ok((clip?.bytes.length || 0) > 200);
  assert.ok(Buffer.from(clip?.bytes || []).includes(ftyp.subarray(4, 8)));
  const file = resolveDeskVideo(root, "prompt-ff001122.mp4");
  const size = await new Promise<string>((resolve, reject) => {
    execFile(
      "ffprobe",
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", file],
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim())),
    );
  });
  assert.equal(size, "1080x1920");
  assert.ok(clip);
  const download = mp4Download(clip);
  assert.equal(download?.type, "video/mp4");
  assert.equal(download?.filename, "prompt-ff001122.mp4");
  assert.deepEqual(download?.bytes, clip.bytes);
  assert.equal(await readFile(path.join(catalog, "print-poster.png"), "utf8"), "keep-catalog");
  assert.equal(existsSync(path.join(root, "public", "catalog", "prompt-ff001122.mp4")), false);
});
