import sharp from "sharp";

export type ProductPhotoKind = "plain" | "garment" | "catalog-page";

export type PhotoBox = { left: number; top: number; width: number; height: number };

export type ProductPhotoInspect = {
  kind: ProductPhotoKind;
  box: PhotoBox | null;
};

/** Where the artwork sits on a clean product photo. Tall garments use the chest. */
export function artworkAnchor(box: PhotoBox) {
  const tall = box.height > box.width * 1.15;
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height * (tall ? 0.38 : 0.5),
    span: Math.max(1, Math.round(Math.min(box.width, box.height) * 0.5)),
  };
}

/**
 * A clean product photo is one garment on a plain ground.
 * A catalog page is busy: uneven corners, or many separate marks.
 * A flat colour is plain, so the artwork stays centred.
 */
export async function inspectProductPhoto(bytes: Uint8Array): Promise<ProductPhotoInspect> {
  const base = sharp(bytes, { failOn: "error" }).rotate();
  const meta = await base.clone().metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  if (!width || !height) return { kind: "plain", box: null };

  const analysisWidth = Math.max(1, Math.min(96, width));
  const analysisHeight = Math.max(1, Math.round((height / width) * analysisWidth));
  const { data, info } = await base
    .clone()
    .resize(analysisWidth, analysisHeight, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const channels = info.channels;
  const lum = (x: number, y: number) => {
    const index = (y * w + x) * channels;
    return data[index] * 0.2126 + data[index + 1] * 0.7152 + data[index + 2] * 0.0722;
  };

  let sum = 0;
  let sumSq = 0;
  const count = w * h;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const value = lum(x, y);
      sum += value;
      sumSq += value * value;
    }
  }
  const mean = sum / count;
  if (Math.sqrt(Math.max(0, sumSq / count - mean * mean)) < 14) return { kind: "plain", box: null };

  const corner = Math.max(2, Math.round(Math.min(w, h) * 0.08));
  const patches = [
    [0, 0],
    [w - corner, 0],
    [0, h - corner],
    [w - corner, h - corner],
  ];
  const stats = patches.map(([x0, y0]) => {
    let total = 0;
    let squares = 0;
    let seen = 0;
    for (let y = y0; y < y0 + corner; y += 1) {
      for (let x = x0; x < x0 + corner; x += 1) {
        const value = lum(x, y);
        total += value;
        squares += value * value;
        seen += 1;
      }
    }
    const patchMean = total / seen;
    return { mean: patchMean, std: Math.sqrt(Math.max(0, squares / seen - patchMean * patchMean)) };
  });
  const means = stats.map((row) => row.mean);
  if (Math.max(...means) - Math.min(...means) > 28 || stats.some((row) => row.std > 22)) {
    return { kind: "catalog-page", box: null };
  }

  const background = means.reduce((total, value) => total + value, 0) / means.length;
  const mask = new Uint8Array(count);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (Math.abs(lum(x, y) - background) > 34) mask[y * w + x] = 1;
    }
  }

  const seen = new Uint8Array(count);
  const components: { area: number; minX: number; minY: number; maxX: number; maxY: number }[] = [];
  const stack: number[] = [];
  const minArea = Math.max(4, Math.round(count * 0.002));
  for (let start = 0; start < count; start += 1) {
    if (!mask[start] || seen[start]) continue;
    let area = 0;
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const index = stack.pop() as number;
      const x = index % w;
      const y = (index - x) / w;
      area += 1;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      const neighbors = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ];
      for (const [nx, ny] of neighbors) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const next = ny * w + nx;
        if (seen[next] || !mask[next]) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (area >= minArea) components.push({ area, minX, minY, maxX, maxY });
  }
  if (!components.length) return { kind: "plain", box: null };
  components.sort((a, b) => b.area - a.area);
  const largest = components[0];
  const foreground = components.reduce((total, row) => total + row.area, 0);
  const cover = largest.area / count;
  if (components.length >= 6 || largest.area / foreground < 0.62 || cover < 0.08 || cover > 0.94) {
    return { kind: "catalog-page", box: null };
  }

  const scaleX = width / w;
  const scaleY = height / h;
  const left = Math.max(0, Math.floor(largest.minX * scaleX));
  const top = Math.max(0, Math.floor(largest.minY * scaleY));
  const right = Math.min(width, Math.ceil((largest.maxX + 1) * scaleX));
  const bottom = Math.min(height, Math.ceil((largest.maxY + 1) * scaleY));
  return {
    kind: "garment",
    box: { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) },
  };
}
