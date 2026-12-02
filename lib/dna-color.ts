import sharp from "sharp";

// ─────────────────────────────────────────────────────────────────────────────
// Colour utilities for Brand DNA: parsing, CIEDE2000 distance, clustering, and
// palette extraction from images (alpha-aware, so logos work).
// ─────────────────────────────────────────────────────────────────────────────

export type RGB = [number, number, number];

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
export const toHex = (c: RGB): string =>
  `#${c.map((v) => clamp(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

export function hexToRgb(hex: string): RGB {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}

// #rgb, #rrggbb, rgb(), rgba() (alpha < 0.5 → null), hsl() not supported on purpose.
export function parseColor(raw: string): RGB | null {
  const s = raw.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})\b/);
  if (m) return hexToRgb(m[1]);
  m = s.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([\d.]+%?))?\s*\)/);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (a < 0.5) return null;
    return [clamp(+m[1]), clamp(+m[2]), clamp(+m[3])];
  }
  if (s === "white") return [255, 255, 255];
  if (s === "black") return [0, 0, 0];
  return null;
}

export function luminance(c: RGB): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
// Perceived brightness 0..1 (matches how a human reads "dark" vs "light").
export const brightness = (c: RGB) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

export function saturation(c: RGB): number {
  const mx = Math.max(...c), mn = Math.min(...c);
  return mx === 0 ? 0 : (mx - mn) / mx;
}
// Black, white and greys (and near-black / near-white tints) are "neutral", not brand hues.
export const isNeutral = (c: RGB) => saturation(c) < 0.2 || brightness(c) > 0.94 || brightness(c) < 0.07;
export const isVivid = (c: RGB) => saturation(c) > 0.35 && brightness(c) > 0.12 && brightness(c) < 0.92;

// ── CIEDE2000 ────────────────────────────────────────────────────────────────
function rgbToLab(c: RGB): [number, number, number] {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = [lin(c[0]), lin(c[1]), lin(c[2])];
  let x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  let y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
  let z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function deltaE2000(a: RGB | string, b: RGB | string): number {
  const c1 = typeof a === "string" ? hexToRgb(a) : a;
  const c2 = typeof b === "string" ? hexToRgb(b) : b;
  const [L1, a1, b1] = rgbToLab(c1);
  const [L2, a2, b2] = rgbToLab(c2);
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7))));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h1p = (Math.atan2(b1, a1p) / rad + 360) % 360;
  const h2p = (Math.atan2(b2, a2p) / rad + 360) % 360;
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * rad) / 2);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p === 0) hbp = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) hbp /= 2;
  else hbp = (hbp + (h1p + h2p < 360 ? 360 : -360)) / 2;
  const T =
    1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) +
    0.32 * Math.cos((3 * hbp + 6) * rad) - 0.2 * Math.cos((4 * hbp - 63) * rad);
  const dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
  const Rc = 2 * Math.sqrt(Math.pow(Cbp, 7) / (Math.pow(Cbp, 7) + Math.pow(25, 7)));
  const Sl = 1 + (0.015 * Math.pow(Lbp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
  const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(
    Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2) + Rt * (dCp / Sc) * (dHp / Sh)
  );
}

// ── clustering ───────────────────────────────────────────────────────────────
export interface WeightedColor {
  hex: string;
  weight: number;
  sources: string[];
}

// Merge colours closer than `maxDE` (weights add; the heaviest member names the cluster).
export function clusterColors(items: WeightedColor[], maxDE = 12): WeightedColor[] {
  const sorted = [...items].sort((a, b) => b.weight - a.weight);
  const out: WeightedColor[] = [];
  for (const it of sorted) {
    const hit = out.find((o) => deltaE2000(o.hex, it.hex) < maxDE);
    if (hit) {
      hit.weight += it.weight;
      for (const s of it.sources) if (!hit.sources.includes(s)) hit.sources.push(s);
    } else out.push({ ...it, sources: [...it.sources] });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

// ── image palette (alpha-aware) ──────────────────────────────────────────────
export interface ImagePalette {
  vivid: WeightedColor[]; // saturated hues, by share of opaque pixels
  neutrals: WeightedColor[]; // black / white / grey, by share
  meanBrightness: number; // 0..1 over opaque pixels
  opaqueShare: number; // 0..1, how much of the image is not transparent
}

export async function imagePalette(buf: Buffer, tag: string, size = 72): Promise<ImagePalette> {
  const { data, info } = await sharp(buf)
    .ensureAlpha()
    .resize(size, size, { fit: "inside", withoutEnlargement: false })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const px = info.width * info.height;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let opaque = 0, bright = 0;
  for (let i = 0; i < px; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3];
    if (a < 128) continue;
    opaque++;
    bright += brightness([r, g, b]);
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    buckets.set(key, e);
  }
  const vivid: WeightedColor[] = [], neutrals: WeightedColor[] = [];
  buckets.forEach((e) => {
    const c: RGB = [e.r / e.n, e.g / e.n, e.b / e.n];
    const item = { hex: toHex(c), weight: e.n / Math.max(1, opaque), sources: [tag] };
    (isNeutral(c) ? neutrals : isVivid(c) ? vivid : neutrals).push(item);
  });
  return {
    vivid: clusterColors(vivid, 14).slice(0, 5),
    neutrals: clusterColors(neutrals, 10).slice(0, 4),
    meanBrightness: opaque ? bright / opaque : 0.5,
    opaqueShare: px ? opaque / px : 0,
  };
}
