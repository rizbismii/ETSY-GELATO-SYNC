import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { deskBatchDirectory, findDeskDesignImage, isInsideDesk, isLiveCatalogPath, resolveDeskBatchName } from "./daily-batch-desk.ts";
import { parsePrintRowBlank, printRowDesignIds, printRowMockupName } from "./print-row-designs.ts";

/** Shown when Ads has no token, or this card has no video file. */
export const MISSING_REEL_SENTENCE = "Save a Meta access token on Ads and a mockup video on this card first.";

/** A Windows install that is often not on PATH. */
export const WINDOWS_FFMPEG = "C:\\ffmpeg\\bin\\ffmpeg.exe";

/** PATH name, or the Windows install when that file is present. */
export function ffmpegCommand(exists: (file: string) => boolean = existsSync) {
  if (exists(WINDOWS_FFMPEG)) return WINDOWS_FFMPEG;
  return "ffmpeg";
}

const CLIP_ID = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const VIDEO_NAME = /^[a-z0-9]+(?:[-_][a-z0-9]+)*\.(mp4|frames\.json)$/;
const PROMPT_ID = /^prompt-[a-f0-9]{8}$/;
const FRAME_COUNT = 8;
/** Vertical reel size. A smaller file looks soft when the card or a phone scales it up. */
const CLIP_W = 1080;
const CLIP_H = 1920;
/**
 * zoompan resamples with a soft scaler. Lanczos builds a frame twice as large
 * first, so the 1080×1920 picture is a downsample of the full still.
 */
const PREP_W = CLIP_W * 2;
const PREP_H = CLIP_H * 2;

export type MockupMotion = {
  direction: "in" | "out";
  amount: number;
  originX: number;
  originY: number;
  seconds: number;
  fps: number;
};

export type FfmpegRunner = (input: {
  inputPath: string;
  outputPath: string;
  filter: string;
  frames: number;
  fps: number;
}) => Promise<void>;

export type DeskClip = {
  id: string;
  kind: "mp4" | "frames";
  file: string;
  bytes: Uint8Array;
  type: string;
};

/** Prompt words pick a camera move. The words themselves are not drawn into the file. */
export function motionFromPrompt(prompt: string): MockupMotion {
  const text = prompt.toLowerCase();
  const direction = /\b(zoom\s*out|pull back|wider|further)\b/.test(text) ? "out" : "in";
  const seconds = /\b(fast|quick)\b/.test(text) ? 3 : /\b(slow|gentle)\b/.test(text) ? 4 : 3;
  let originX = 0.5;
  let originY = 0.5;
  if (/\bleft\b/.test(text)) originX = 0.3;
  if (/\bright\b/.test(text)) originX = 0.7;
  if (/\b(up|top)\b/.test(text)) originY = 0.3;
  if (/\b(down|bottom)\b/.test(text)) originY = 0.7;
  return { direction, amount: 1.16, originX, originY, seconds, fps: 8 };
}

export function motionFrameCount(motion: MockupMotion) {
  return motion.seconds * motion.fps;
}

/** Filter graph built only from fixed settings and numbers, so a prompt cannot change the ffmpeg command. */
export function ffmpegZoompanFilter(motion: MockupMotion) {
  const frames = motionFrameCount(motion);
  const step = ((motion.amount - 1) / frames).toFixed(4);
  const z =
    motion.direction === "out"
      ? `if(eq(on,0),${motion.amount.toFixed(2)},max(zoom-${step},1))`
      : `if(eq(on,0),1,min(zoom+${step},${motion.amount.toFixed(2)}))`;
  const x = `(iw-iw/zoom)*${motion.originX.toFixed(3)}`;
  const y = `(ih-ih/zoom)*${motion.originY.toFixed(3)}`;
  return [
    `scale=${PREP_W}:${PREP_H}:force_original_aspect_ratio=increase:flags=lanczos`,
    `crop=${PREP_W}:${PREP_H}`,
    `zoompan=z='${z}':x='${x}':y='${y}':d=${frames}:s=${CLIP_W}x${CLIP_H}:fps=${motion.fps}`,
  ].join(",");
}

export function videoDirectory(root = process.cwd()) {
  return path.join(deskBatchDirectory(root), "videos");
}

export function resolveDeskVideo(root: string, name: string) {
  if (!VIDEO_NAME.test(name)) throw new Error("Unknown video");
  const dir = path.resolve(videoDirectory(root));
  const target = path.resolve(dir, name);
  if (path.dirname(target) !== dir) throw new Error("Unknown video");
  const desk = deskBatchDirectory(root);
  if (!isInsideDesk(desk, target) || isLiveCatalogPath(target, desk)) throw new Error("Video stays on this desk");
  return target;
}

export function newPromptClipId() {
  return `prompt-${randomBytes(4).toString("hex")}`;
}

export async function listCardVideos(root = process.cwd()) {
  const videos: Record<string, "mp4" | "frames"> = {};
  let names: string[] = [];
  try {
    names = await readdir(videoDirectory(root));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return videos;
    throw error;
  }
  for (const id of printRowDesignIds()) {
    if (names.includes(`${id}.mp4`)) videos[id] = "mp4";
    else if (names.includes(`${id}.frames.json`)) videos[id] = "frames";
  }
  return videos;
}

export async function readDeskClip(root: string, id: string): Promise<DeskClip | null> {
  if (!CLIP_ID.test(id)) throw new Error("Unknown video");
  const mp4 = await readNamedClip(root, id, "mp4");
  if (mp4) return mp4;
  return readNamedClip(root, id, "frames");
}

/** A download is the mp4 only. A frame sequence stays on the desk and is not a file to save. */
export function mp4Download(clip: DeskClip) {
  if (clip.kind !== "mp4") return null;
  const filename = `${clip.id}.mp4`;
  if (!VIDEO_NAME.test(filename)) return null;
  return { bytes: clip.bytes, type: "video/mp4" as const, filename };
}

async function readNamedClip(root: string, id: string, kind: "mp4" | "frames"): Promise<DeskClip | null> {
  const file = kind === "mp4" ? `${id}.mp4` : `${id}.frames.json`;
  try {
    const bytes = new Uint8Array(await readFile(resolveDeskVideo(root, file)));
    if (!bytes.byteLength) return null;
    return {
      id,
      kind,
      file,
      bytes,
      type: kind === "mp4" ? "video/mp4" : "application/json",
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function makeCardMockupVideo(input: {
  designId: string;
  blankId: string;
  root?: string;
  prompt?: string;
  ffmpeg?: FfmpegRunner | null;
}) {
  if (!printRowDesignIds().includes(input.designId)) throw new Error("Unknown design");
  parsePrintRowBlank(input.blankId);
  const root = input.root ?? process.cwd();
  const still = await cardStill(root, input.designId, input.blankId);
  return writeMockupClip({
    still,
    prompt: input.prompt?.trim() || "zoom in",
    root,
    baseName: input.designId,
    ffmpeg: input.ffmpeg,
  });
}

export async function makePromptMockupVideo(input: {
  still: Uint8Array;
  prompt: string;
  root?: string;
  id?: string;
  ffmpeg?: FfmpegRunner | null;
}) {
  const text = input.prompt.trim();
  if (!text) throw new Error("Add a prompt for this video.");
  if (text.length > 500) throw new Error("Prompt is too long.");
  await assertStillImage(input.still);
  const id = input.id || newPromptClipId();
  if (!PROMPT_ID.test(id)) throw new Error("Unknown video");
  return writeMockupClip({
    still: input.still,
    prompt: text,
    root: input.root ?? process.cwd(),
    baseName: id,
    ffmpeg: input.ffmpeg,
  });
}

/**
 * The design file is the full-resolution still. A mockup shrinks that art onto
 * the garment photo, and scaling that composite back up is what looks soft.
 */
async function cardStill(root: string, designId: string, blankId: string) {
  const dir = deskBatchDirectory(root);
  const image = await findDeskDesignImage(dir, designId);
  if (image?.bytes.byteLength) return image.bytes;
  try {
    const name = printRowMockupName(designId, blankId);
    return new Uint8Array(await readFile(resolveDeskBatchName(dir, name)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  throw new Error("Generate this design first");
}

export async function writeMockupClip(input: {
  still: Uint8Array;
  prompt: string;
  root: string;
  baseName: string;
  ffmpeg?: FfmpegRunner | null;
}) {
  if (!CLIP_ID.test(input.baseName)) throw new Error("Unknown video");
  const motion = motionFromPrompt(input.prompt);
  if (input.ffmpeg === null) return writeFrameSequence(input.root, input.baseName, input.still, motion);
  const runner = input.ffmpeg ?? runSystemFfmpeg;
  try {
    return await writeFfmpegMp4(input.root, input.baseName, input.still, motion, runner);
  } catch (error) {
    if (!ffmpegMissing(error)) throw error;
    return writeFrameSequence(input.root, input.baseName, input.still, motion);
  }
}

async function writeFfmpegMp4(
  root: string,
  baseName: string,
  still: Uint8Array,
  motion: MockupMotion,
  runner: FfmpegRunner,
) {
  const scratch = await mkdtemp(path.join(tmpdir(), "fernora-video-"));
  try {
    const inputPath = path.join(scratch, `still.${stillExtension(still)}`);
    await writeFile(inputPath, still);
    const outputPath = resolveDeskVideo(root, `${baseName}.mp4`);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await runner({
      inputPath,
      outputPath,
      filter: ffmpegZoompanFilter(motion),
      frames: motionFrameCount(motion),
      fps: motion.fps,
    });
    const written = await readFile(outputPath);
    if (!written.byteLength) throw new Error("The video file is empty");
    await unlink(resolveDeskVideo(root, `${baseName}.frames.json`)).catch(ignoreMissing);
    return { id: baseName, kind: "mp4" as const, file: `${baseName}.mp4`, publish: false as const, scope: "desk" as const };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/**
 * Sharp writes still JPEG frames. It does not encode video.
 * The desk plays this file when ffmpeg is not available.
 */
async function writeFrameSequence(root: string, baseName: string, still: Uint8Array, motion: MockupMotion) {
  const frames: string[] = [];
  for (let index = 0; index < FRAME_COUNT; index += 1) {
    const t = index / (FRAME_COUNT - 1);
    const jpeg = await stillFrame(still, motion, t);
    frames.push(Buffer.from(jpeg).toString("base64"));
  }
  const target = resolveDeskVideo(root, `${baseName}.frames.json`);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(
    target,
    JSON.stringify({ kind: "frames", fps: 4, width: CLIP_W, height: CLIP_H, frames }),
  );
  await unlink(resolveDeskVideo(root, `${baseName}.mp4`)).catch(ignoreMissing);
  return {
    id: baseName,
    kind: "frames" as const,
    file: `${baseName}.frames.json`,
    publish: false as const,
    scope: "desk" as const,
  };
}

async function stillFrame(still: Uint8Array, motion: MockupMotion, t: number) {
  const meta = await sharp(still, { failOn: "error" }).metadata();
  const srcW = meta.width || 1;
  const srcH = meta.height || 1;
  const start = motion.direction === "out" ? motion.amount : 1;
  const end = motion.direction === "out" ? 1 : motion.amount;
  const zoom = start + (end - start) * t;
  let cropW = Math.max(1, Math.min(srcW, Math.round(srcW / zoom)));
  let cropH = Math.max(1, Math.min(srcH, Math.round(srcH / zoom)));
  const aspect = CLIP_W / CLIP_H;
  if (cropW / cropH > aspect) cropW = Math.max(1, Math.min(srcW, Math.round(cropH * aspect)));
  else cropH = Math.max(1, Math.min(srcH, Math.round(cropW / aspect)));
  const ox = 0.5 + (motion.originX - 0.5) * t;
  const oy = 0.5 + (motion.originY - 0.5) * t;
  const left = Math.max(0, Math.min(srcW - cropW, Math.round((srcW - cropW) * ox)));
  const top = Math.max(0, Math.min(srcH - cropH, Math.round((srcH - cropH) * oy)));
  const jpeg = await sharp(still, { failOn: "error" })
    .extract({ left, top, width: cropW, height: cropH })
    .resize(CLIP_W, CLIP_H, { kernel: "lanczos3" })
    .jpeg({ quality: 90, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return jpeg;
}

async function assertStillImage(still: Uint8Array) {
  if (!still.byteLength) throw new Error("Add an image for this video.");
  if (still.byteLength > 12_000_000) throw new Error("That image is too large.");
  try {
    const meta = await sharp(still, { failOn: "error" }).metadata();
    if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) throw new Error("Use a PNG, JPEG, or WebP image.");
  } catch (error) {
    if ((error as Error).message === "Use a PNG, JPEG, or WebP image.") throw error;
    throw new Error("Use a PNG, JPEG, or WebP image.");
  }
}

export async function runSystemFfmpeg(input: {
  inputPath: string;
  outputPath: string;
  filter: string;
  frames: number;
  fps: number;
}) {
  const args = [
    "-y",
    "-loop",
    "1",
    "-i",
    input.inputPath,
    "-vf",
    input.filter,
    "-frames:v",
    String(input.frames),
    "-r",
    String(input.fps),
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    "-an",
    "-movflags",
    "+faststart",
    input.outputPath,
  ];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpegCommand(), args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      err = (err + chunk.toString()).slice(-500);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(err || `ffmpeg exited ${code}`));
    });
  });
}

function ffmpegMissing(error: unknown) {
  const err = error as NodeJS.ErrnoException;
  if (err.code === "ENOENT") return true;
  return /ENOENT|not found/i.test(err.message || "");
}

function stillExtension(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpg";
  if (bytes[0] === 0x52 && bytes[1] === 0x49) return "webp";
  return "png";
}

function ignoreMissing(error: unknown) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
