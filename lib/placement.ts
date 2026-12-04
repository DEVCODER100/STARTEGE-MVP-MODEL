import sharp from "sharp";

// Keeps ad text off the product: find the product's box, then fit the text and button
// into the free space above or below it. Local and free (no model call).
// The detector relies on the image prompt asking for a plain, smooth background.

export type PixelBox = { x: number; y: number; w: number; h: number };
export type FracBox = PixelBox; // same fields, as fractions (0-1) of the canvas

export const PLACEMENT_RETRIES = 2;
export const PLACEMENT_MESSAGE =
  "We couldn't fit your text without covering the product. Try shorter text, a different size, or generate the ad again.";

export class PlacementError extends Error {
  constructor() {
    super(PLACEMENT_MESSAGE);
    this.name = "PlacementError";
  }
}

const SHAPES: Record<string, string> = {
  "1:1": "square",
  "4:5": "4:5 portrait",
  "9:16": "tall 9:16 vertical",
  "16:9": "wide 16:9 landscape",
  "1.91:1": "wide 1.91:1 landscape",
};

export function framingRule(aspectRatio?: string): string {
  const shape = SHAPES[aspectRatio ?? "1:1"] ?? "square";
  return `Product fully visible and large, centered in the lower 60% of a ${shape} frame, with a margin on all sides. Top 35% is plain, smooth background. No text or logos added.`;
}

/** Run `make`; when it reports a placement failure, run it again, at most `retries` more times. */
export async function withPlacementRetries<T>(make: () => Promise<T>, retries = PLACEMENT_RETRIES): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await make();
    } catch (e) {
      if (!(e instanceof PlacementError) || attempt >= retries) throw e;
      console.warn("[ad-placement] regenerating", { attempt: attempt + 1 });
    }
  }
}

// ── detection ────────────────────────────────────────────────────────────────
const SAMPLE = 256;
const EDGE = 12; // colour step between neighbouring pixels that counts as detail
const CELL = 4;

/** Bounding box of everything that is not smooth background, or null if nothing stands out. */
export async function detectProductBox(image: Buffer): Promise<FracBox | null> {
  const { data, info } = await sharp(image)
    .resize(SAMPLE, SAMPLE, { fit: "inside" })
    .removeAlpha()
    .toColourspace("srgb")
    .blur(0.7)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels } = info;
  const cols = Math.ceil(W / CELL);
  const rows = Math.ceil(H / CELL);
  const hits = new Uint16Array(cols * rows);
  const step = (a: number, b: number) =>
    Math.max(Math.abs(data[a] - data[b]), Math.abs(data[a + 1] - data[b + 1]), Math.abs(data[a + 2] - data[b + 2]));
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const i = (y * W + x) * channels;
      if (step(i, i + channels) > EDGE || step(i, i + W * channels) > EDGE) {
        hits[Math.floor(y / CELL) * cols + Math.floor(x / CELL)]++;
      }
    }
  }

  // Connected groups of busy cells (a gap of one cell is bridged).
  const seen = new Uint8Array(cols * rows);
  const groups: { n: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  for (let start = 0; start < hits.length; start++) {
    if (hits[start] < 2 || seen[start]) continue;
    seen[start] = 1;
    const queue = [start];
    const g = { n: 0, x0: cols, y0: rows, x1: 0, y1: 0 };
    while (queue.length) {
      const c = queue.pop()!;
      const cx = c % cols;
      const cy = Math.floor(c / cols);
      g.n++;
      g.x0 = Math.min(g.x0, cx);
      g.y0 = Math.min(g.y0, cy);
      g.x1 = Math.max(g.x1, cx);
      g.y1 = Math.max(g.y1, cy);
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          const k = ny * cols + nx;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[k] || hits[k] < 2) continue;
          seen[k] = 1;
          queue.push(k);
        }
      }
    }
    groups.push(g);
  }
  if (!groups.length) return null;
  const largest = Math.max(...groups.map((g) => g.n));
  if (largest < 6) return null; // specks only
  const kept = groups.filter((g) => g.n >= largest * 0.15);
  const x0 = Math.min(...kept.map((g) => g.x0)) * CELL;
  const y0 = Math.min(...kept.map((g) => g.y0)) * CELL;
  const x1 = Math.min(W, (Math.max(...kept.map((g) => g.x1)) + 1) * CELL);
  const y1 = Math.min(H, (Math.max(...kept.map((g) => g.y1)) + 1) * CELL);
  return { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };
}

/** A box touching the frame means the product is (very likely) cut off. */
export function isCutOff(box: FracBox, tolerance = 0.012): boolean {
  return box.x <= tolerance || box.y <= tolerance || box.x + box.w >= 1 - tolerance || box.y + box.h >= 1 - tolerance;
}

// ── layout ───────────────────────────────────────────────────────────────────
export interface TextItem {
  id: string;
  text: string;
  size: number; // preferred font size, px
  min: number; // smallest readable font size, px
  maxLines: number;
  lineHeight: number; // multiple of the font size
  padX?: number; // horizontal padding inside the element, in font sizes (button)
}

/** Width in px of `text` for item `id` at `size` px. */
export type Measure = (id: string, text: string, size: number) => number;

export interface Placed {
  id: string;
  band: "top" | "bottom";
  lines: string[];
  size: number;
  y: number;
  h: number;
  w: number; // widest line plus padding
}

function wrapItem(item: TextItem, size: number, maxW: number, measure: Measure): { lines: string[]; w: number } | null {
  const pad = (item.padX ?? 0) * size * 2;
  const room = maxW - pad;
  const lines: string[] = [];
  let line = "";
  for (const word of item.text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(item.id, next, size) > room) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const widest = Math.max(0, ...lines.map((l) => measure(item.id, l, size)));
  return lines.length <= item.maxLines && widest <= room ? { lines, w: widest + pad } : null; // never cut text
}

/**
 * Put every item in the free band above and/or below the product, at the largest size that fits.
 * Reading order is kept: the first items go on top. Returns null when there is not enough space.
 */
export function planLayout(
  canvas: { w: number; h: number },
  product: PixelBox,
  items: TextItem[],
  measure: Measure
): Placed[] | null {
  const safeX = Math.round(canvas.w * 0.05);
  const safeY = Math.round(canvas.h * 0.05);
  const gap = Math.round(Math.min(canvas.w, canvas.h) * 0.022);
  const maxW = canvas.w - safeX * 2;
  const top = { y0: safeY, y1: Math.floor(product.y) - gap };
  const bottom = { y0: Math.ceil(product.y + product.h) + gap, y1: canvas.h - safeY };

  for (let step = 20; step >= 4; step--) {
    const scale = step / 20;
    const sized = items.map((item) => {
      const size = Math.max(item.min, Math.round(item.size * scale));
      const fit = wrapItem(item, size, maxW, measure);
      return fit && { id: item.id, size, lines: fit.lines, w: fit.w, h: Math.round(fit.lines.length * size * item.lineHeight) };
    });
    if (sized.some((s) => !s)) continue;
    const all = sized as NonNullable<(typeof sized)[number]>[];
    const height = (list: typeof all) => list.reduce((sum, s) => sum + s.h, 0) + gap * Math.max(0, list.length - 1);

    for (let split = all.length; split >= 0; split--) {
      const upper = all.slice(0, split);
      const lower = all.slice(split);
      if (upper.length && height(upper) > top.y1 - top.y0) continue;
      if (lower.length && height(lower) > bottom.y1 - bottom.y0) continue;
      const stack = (list: typeof all, band: Placed["band"], from: number): Placed[] => {
        let y = from;
        return list.map((s) => {
          const placed = { ...s, band, y };
          y += s.h + gap;
          return placed;
        });
      };
      return [
        ...stack(upper, "top", top.y0 + Math.round((top.y1 - top.y0 - height(upper)) / 2)),
        ...stack(lower, "bottom", bottom.y0 + Math.round((bottom.y1 - bottom.y0 - height(lower)) / 2)),
      ];
    }
  }
  return null;
}

// ── composing a picture so the product sits where we want it ──────────────────
/** Centre `product` in the lower 60% of the canvas. Returns where it landed. */
export async function placeInLowerArea(
  background: Buffer,
  product: Buffer,
  W: number,
  H: number
): Promise<{ image: Buffer; box: FracBox }> {
  const meta = await sharp(product).metadata();
  const scale = Math.min((W * 0.84) / meta.width!, (H * 0.54) / meta.height!);
  const w = Math.round(meta.width! * scale);
  const h = Math.round(meta.height! * scale);
  const left = Math.round((W - w) / 2);
  const top = Math.round(H * 0.4 + (H * 0.54 - h) / 2);
  const image = await sharp(background)
    .composite([{ input: await sharp(product).resize(w, h).toBuffer(), left, top }])
    .jpeg({ quality: 95 })
    .toBuffer();
  return { image, box: { x: left / W, y: top / H, w: w / W, h: h / H } };
}

/**
 * Change shape without cropping: the whole picture is scaled to fit, anchored to the bottom,
 * and its edge pixels are stretched over the new space.
 */
export async function fitWithoutCrop(
  source: Buffer,
  box: FracBox,
  W: number,
  H: number,
  shrink = 1
): Promise<{ image: Buffer; box: FracBox }> {
  const meta = await sharp(source).metadata();
  const scale = Math.min(W / meta.width!, H / meta.height!) * shrink;
  const w = Math.min(W, Math.round(meta.width! * scale));
  const h = Math.min(H, Math.round(meta.height! * scale));
  const left = Math.floor((W - w) / 2);
  const top = H - h;
  const scaled = await sharp(source).resize(w, h, { fit: "fill" }).toBuffer();
  const image = await sharp(scaled)
    .extend({ left, right: W - w - left, top, bottom: 0, extendWith: "copy" })
    .jpeg({ quality: 95 })
    .toBuffer();
  return {
    image,
    box: { x: (left + box.x * w) / W, y: (top + box.y * h) / H, w: (box.w * w) / W, h: (box.h * h) / H },
  };
}
