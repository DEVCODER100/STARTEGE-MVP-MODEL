import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import path from "path";
import { getPosterPreset, type PosterPreset, type PosterFontKey, type CtaLook } from "./poster-presets";

// ─────────────────────────────────────────────────────────────────────────────
// POSTER EXTRAS LAYER — the code-drawn half of poster mode.
//
// Ideogram draws the headline, subheadline and hero, and leaves the bottom zone
// calm and empty (lib/poster-prompt.ts). This module draws everything FACTUAL in
// that zone, deterministically: price, old price (struck through), discount badge,
// checklist (filled check badges), urgency line, CTA, fine print and the user's
// real logo. Pure buffers in / buffer out (no network, no storage) so a text edit
// can re-run it over the stored Ideogram image with no Ideogram call.
//
// Colours: accent + text colour are SAMPLED from the generated image.
// Text budget: 1 offer group (price + old price + discount + urgency), ≤3 bullets,
// 1 CTA, 1 fine-print line. Minimum text size: 2.5% of image height.
// ─────────────────────────────────────────────────────────────────────────────

export interface PosterExtras {
  price?: string; // "₹2,499"
  oldPrice?: string; // "₹3,999" (drawn struck through)
  discount?: string; // "-38%" / "SAVE 38%"
  urgency?: string; // "Ends Sunday"
  bullets?: string[]; // ≤3
  cta?: string | null; // "Shop Now"; empty = no button
  finePrint?: string; // "T&Cs apply. While stocks last."
}

export type LogoCorner = "br" | "bl" | "bc";

export interface PosterRenderState {
  v: 4;
  backgroundUrl: string; // the Ideogram image (headline + subline + hero, EMPTY bottom zone)
  presetId: string;
  aspectRatio: string;
  zoneFrac: number; // empty zone share actually reserved in the Ideogram prompt
  headline: string; // baked into the background — changing it needs a new Ideogram call
  subhead: string;
  extras: PosterExtras;
  accent?: string; // override the sampled accent
  ctaLook?: CtaLook;
  logoUrl?: string;
  logoCorner?: LogoCorner;
}

export const MIN_TEXT_FRAC = 0.025; // minimum text height = 2.5% of image height

// ── fonts (free Google fonts, OFL — files live in /fonts) ────────────────────
const FONT_FILES: Record<PosterFontKey, { family: string; files: string[] }> = {
  inter: {
    family: "PosterInter",
    files: ["Inter_18pt-Regular.ttf", "Inter_18pt-SemiBold.ttf", "Inter_18pt-Bold.ttf", "Inter_18pt-ExtraBold.ttf"],
  },
  anton: { family: "PosterAnton", files: ["Anton-Regular.ttf"] },
  fraunces: { family: "PosterFraunces", files: ["Fraunces.ttf"] },
  archivo: { family: "PosterArchivo", files: ["ArchivoBlack-Regular.ttf"] },
  orbitron: { family: "PosterOrbitron", files: ["Orbitron-Variable.ttf"] },
  barlow: {
    family: "PosterBarlow",
    files: ["BarlowCondensed-Regular.ttf", "BarlowCondensed-SemiBold.ttf", "BarlowCondensed-Bold.ttf"],
  },
};

let fontsReady = false;
function ensurePosterFonts(): void {
  if (fontsReady) return;
  for (const { family, files } of Object.values(FONT_FILES)) {
    for (const f of files) {
      try {
        GlobalFonts.registerFromPath(path.join(process.cwd(), "fonts", f), family);
      } catch {
        /* missing file → falls back to sans-serif */
      }
    }
  }
  fontsReady = true;
}
// Inter is the per-glyph fallback (it carries ₹ and the other currency symbols that Anton/Archivo/Orbitron lack).
const fam = (k: PosterFontKey) => `"${FONT_FILES[k].family}", "PosterInter", Arial, sans-serif`;

// ── colour helpers ───────────────────────────────────────────────────────────
function rgbOf(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  if (h.length < 6) return [128, 128, 128];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
const toHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`.toUpperCase();
function lum(r: number, g: number, b: number): number {
  const l = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b);
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}
function shade(hex: string, dl: number): string {
  const [r, g, b] = rgbOf(hex);
  const [h, s, l] = rgb2hsl(r, g, b);
  const [nr, ng, nb] = hsl2rgb(h, s, Math.max(0, Math.min(1, l + dl)));
  return toHex(nr, ng, nb);
}

type Ctx = import("@napi-rs/canvas").SKRSContext2D;

// Dominant VIVID colour of the generated image, lifted so it works as a CTA/badge
// colour on that same background (the benchmark CTAs are brighter than their bg).
export function sampleAccent(ctx: Ctx, W: number, H: number): string {
  const N = 64;
  const small = createCanvas(N, N);
  const sctx = small.getContext("2d");
  sctx.drawImage(ctx.canvas as unknown as import("@napi-rs/canvas").Canvas, 0, 0, W, H, 0, 0, N, N);
  const { data } = sctx.getImageData(0, 0, N, N);
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const [, s, l] = rgb2hsl(r, g, b);
    if (s < 0.35 || l < 0.12 || l > 0.88) continue; // skip greys / near-black / near-white
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n += 1; e.r += r; e.g += g; e.b += b;
    buckets.set(key, e);
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  let bestScore = 0;
  buckets.forEach((e) => {
    const [, s] = rgb2hsl(e.r / e.n, e.g / e.n, e.b / e.n);
    const score = e.n * (0.4 + s);
    if (score > bestScore) { bestScore = score; best = e; }
  });
  if (!best) return "#FFFFFF";
  const b = best as { n: number; r: number; g: number; b: number };
  const [h, s] = rgb2hsl(b.r / b.n, b.g / b.n, b.b / b.n);
  const [r, g, bl] = hsl2rgb(h, Math.max(s, 0.75), 0.52); // vivid + bright
  return toHex(r, g, bl);
}

function zoneLum(ctx: Ctx, x: number, y: number, w: number, h: number): number {
  try {
    const d = ctx.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, w), Math.max(1, h)).data;
    const stride = Math.max(1, Math.floor((w * h) / 2000));
    let sum = 0, n = 0;
    for (let i = 0; i < w * h; i += stride) { sum += lum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); n++; }
    return n ? sum / n : 0.2;
  } catch {
    return 0.2;
  }
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ── TEXT BUDGET ──────────────────────────────────────────────────────────────
// Hard limits, enforced in code (the prompt can be ignored; this can't).
export function applyTextBudget(input: PosterExtras): { extras: PosterExtras; warnings: string[] } {
  const warnings: string[] = [];
  const clip = (v: string | undefined, max: number, label: string): string | undefined => {
    const s = (v ?? "").replace(/\s+/g, " ").trim();
    if (!s) return undefined;
    if (s.length > max) { warnings.push(`${label} truncated to ${max} chars`); return s.slice(0, max).trim(); }
    return s;
  };
  const bullets = (input.bullets ?? [])
    .map((b) => clip(b.replace(/[✓✔☑✅]/g, ""), 28, "bullet"))
    .filter((b): b is string => !!b);
  if (bullets.length > 3) warnings.push(`bullets capped at 3 (dropped ${bullets.length - 3})`);
  // Offer facts are the founder's own words: drawn EXACTLY as typed, never cut or
  // reformatted (the layout shrinks or stacks instead; input length is limited at the API).
  const exact = (v: string | undefined) => (v ?? "").trim() || undefined;
  const price = exact(input.price);
  const extras: PosterExtras = {
    price,
    oldPrice: price ? exact(input.oldPrice) : undefined, // old price only alongside a price
    discount: exact(input.discount),
    urgency: exact(input.urgency),
    bullets: bullets.slice(0, 3),
    cta: clip(input.cta ?? undefined, 24, "cta"),
    finePrint: clip(input.finePrint, 90, "finePrint"),
  };
  if (input.oldPrice && !price) warnings.push("oldPrice ignored (no price)");
  return { extras, warnings };
}

// ── LAYOUT ───────────────────────────────────────────────────────────────────
// Nothing is ever dropped silently. When an element does not fit on one line the
// layout changes shape instead: the checklist STACKS vertically, the price block
// and CTA stack. Sizes shrink toward the 2.5% minimum before anything overflows.
// If it still cannot fit, the text is still drawn and a WARNING is returned.
interface Sizes {
  bullet: number; price: number; old: number; badge: number; cta: number; urg: number; fine: number;
  rowBullets: number; rowMain: number; rowUrg: number; rowFoot: number; gap: number;
}
interface Layout {
  z: Sizes;
  bulletsMode: "row" | "stack";
  mainMode: "row" | "stack";
  total: number;
}

function baseSizes(H: number, s: number): Sizes {
  const min = Math.round(MIN_TEXT_FRAC * H);
  const px = (frac: number) => Math.max(min, Math.round(frac * H * s));
  return {
    bullet: px(0.03), price: px(0.052), old: px(0.03), badge: px(0.026), cta: px(0.032), urg: px(0.026), fine: px(0.025),
    rowBullets: 0, rowMain: 0, rowUrg: 0, rowFoot: 0, gap: Math.round(0.012 * H * s),
  };
}
function stackHeight(z: Sizes): number {
  const rows = [z.rowBullets, z.rowMain, z.rowUrg, z.rowFoot].filter((r) => r > 0);
  return rows.reduce((a, b) => a + b, 0) + z.gap * Math.max(0, rows.length - 1);
}

const BOTTOM_MARGIN = 0.035; // of H
const TOP_PAD = 0.012; // of H
const LOGO_H_FRAC = 0.04;

function layoutFor(ctx: Ctx, e: PosterExtras, preset: PosterPreset, W: number, H: number, s: number, logoH: number): Layout {
  const innerW = W - Math.round(W * 0.06) * 2;
  const z = baseSizes(H, s);
  const n = e.bullets?.length ?? 0;

  let bulletsMode: Layout["bulletsMode"] = "row";
  if (n) {
    if (bulletsRowWidth(ctx, e, z, preset) > innerW) bulletsMode = "stack";
    z.rowBullets = bulletsMode === "row" ? Math.round(z.bullet * 1.9) : Math.round(n * z.bullet * 1.75);
  }

  const priceBlock = e.price ? Math.round(z.price * 1.25) : 0;
  const ctaBlock = e.cta ? Math.round(z.cta * 2.3) : 0;
  let mainMode: Layout["mainMode"] = "row";
  if (priceBlock && ctaBlock && priceClusterWidth(ctx, e, z, preset) + ctaGeometry(ctx, e.cta!, z, preset).w + Math.round(z.cta * 1.5) > innerW) {
    mainMode = "stack";
  }
  z.rowMain = mainMode === "stack" ? priceBlock + z.gap + ctaBlock : Math.max(priceBlock, ctaBlock);

  z.rowUrg = e.urgency ? Math.round(z.urg * 1.6) : 0;
  z.rowFoot = Math.max(e.finePrint ? Math.round(z.fine * 1.6) : 0, logoH);
  return { z, bulletsMode, mainMode, total: stackHeight(z) };
}

function measureCtx(): Ctx {
  ensurePosterFonts();
  return createCanvas(10, 10).getContext("2d");
}

// How much of the canvas the empty zone must be for these extras to fit at the
// default sizes. The orchestrator calls this BEFORE generating, so the Ideogram
// prompt reserves enough room (never less than the preset default, never > 0.32).
export function requiredZoneFrac(
  extras: PosterExtras, preset: PosterPreset, hasLogo: boolean, H = 2240, W = 1792
): number {
  const e = applyTextBudget(extras).extras;
  const L = layoutFor(measureCtx(), e, preset, W, H, 1, hasLogo ? Math.round(LOGO_H_FRAC * H) : 0);
  const need = (L.total + (BOTTOM_MARGIN + TOP_PAD) * H) / H;
  return Math.min(0.32, Math.max(preset.emptyZoneFrac, Math.ceil(need * 100) / 100));
}

export interface DrawExtrasOptions {
  extras: PosterExtras;
  presetId?: string;
  zoneFrac?: number; // the empty bottom share reserved in the Ideogram prompt
  accent?: string; // override the sampled accent
  logo?: Buffer; // the user's REAL uploaded logo
  logoCorner?: LogoCorner;
  ctaLook?: CtaLook; // override the preset's button style (e.g. on a light band)
}
export interface DrawExtrasResult {
  buffer: Buffer;
  accent: string;
  textColor: string;
  zoneFrac: number;
  warnings: string[]; // anything the user should know: clipped text, stacked layouts, overflow
  layout: { bullets: "row" | "stack"; main: "row" | "stack"; scale: number };
  drawn: PosterExtras;
}

export async function drawPosterExtras(image: Buffer, opts: DrawExtrasOptions): Promise<DrawExtrasResult> {
  ensurePosterFonts();
  const base = getPosterPreset(opts.presetId);
  const preset: PosterPreset = opts.ctaLook ? { ...base, ctaLook: opts.ctaLook } : base;
  const img = await loadImage(image);
  const W = img.width, H = img.height;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);

  const budget = applyTextBudget(opts.extras);
  const warnings = [...budget.warnings];
  const e = budget.extras;

  const zoneFrac = opts.zoneFrac ?? preset.emptyZoneFrac;
  const zoneTop = Math.round(H * (1 - zoneFrac));
  const avail = Math.round(H * zoneFrac) - Math.round((BOTTOM_MARGIN + TOP_PAD) * H);
  const sx = Math.round(W * 0.06);
  const innerW = W - sx * 2;

  // logo geometry
  let logoImg: import("@napi-rs/canvas").Image | null = null;
  let logoW = 0, logoH = 0;
  if (opts.logo) {
    try {
      logoImg = await loadImage(opts.logo);
      logoH = Math.round(LOGO_H_FRAC * H);
      logoW = Math.round((logoImg.width / logoImg.height) * logoH);
      const maxW = Math.round(W * 0.16);
      if (logoW > maxW) { logoW = maxW; logoH = Math.round((logoImg.height / logoImg.width) * logoW); }
    } catch {
      warnings.push("logo could not be read — drawn without it");
      logoImg = null;
    }
  }

  // ── fit: shrink toward the minimum size; change shape (stack) instead of dropping ──
  let s = 1;
  let L = layoutFor(ctx, e, preset, W, H, s, logoH);
  while (L.total > avail && s > 0.7) {
    s = Math.round((s - 0.05) * 100) / 100;
    L = layoutFor(ctx, e, preset, W, H, s, logoH);
  }
  const overflow = L.total - avail;
  if (overflow > 0) {
    warnings.push(
      `Text does not fit the empty zone even at minimum size (over by ${overflow}px, ${((overflow / H) * 100).toFixed(1)}% of height). All text is still drawn, but it extends above the reserved zone and may overlap the product — shorten the copy or reserve a larger zone.`
    );
  }
  if (L.bulletsMode === "stack") warnings.push("Checklist did not fit on one line — stacked vertically.");
  if (L.mainMode === "stack") warnings.push("Price and CTA did not fit side by side — stacked.");
  const z = L.z;

  // ── colours: sampled from the image ────────────────────────────────────────
  const accent = opts.accent || sampleAccent(ctx, W, H);
  const [ar, ag, ab] = rgbOf(accent);
  const accentLum = lum(ar, ag, ab);
  const ctaText = accentLum > 0.35 ? "#0C140C" : "#FFFFFF";
  const bgLum = zoneLum(ctx, 0, zoneTop, W, H - zoneTop);
  const whiteC = contrast(1, bgLum), blackC = contrast(0.004, bgLum);
  const textColor = whiteC >= blackC ? "#FFFFFF" : "#111111";
  if (Math.max(whiteC, blackC) < 4.5) {
    // Mid-tone zone: feathered vertical scrim so the code text always reads.
    const g = ctx.createLinearGradient(0, zoneTop - H * 0.04, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.35, "rgba(0,0,0,0.45)");
    g.addColorStop(1, "rgba(0,0,0,0.62)");
    ctx.fillStyle = g;
    ctx.fillRect(0, zoneTop - Math.round(H * 0.04), W, H - zoneTop + Math.round(H * 0.04));
  }

  // ── vertical placement ─────────────────────────────────────────────────────
  const total = L.total;
  let y =
    overflow > 0
      ? H - Math.round(BOTTOM_MARGIN * H) - total // anchored to the bottom; grows upward
      : zoneTop + Math.round(H * TOP_PAD) + Math.round((avail - total) * 0.55);
  ctx.textBaseline = "middle";
  ctx.letterSpacing = "0px";
  let footY = 0;

  // Row 1 — checklist: filled check badges (one inline row, or a vertical stack)
  if (e.bullets?.length) {
    ctx.font = `600 ${z.bullet}px ${fam(preset.bodyFont)}`;
    const d = Math.round(z.bullet * 1.35);
    const textGap = Math.round(z.bullet * 0.5);
    const drawItem = (b: string, x: number, cy: number) => {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x + d / 2, cy, d / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ctaText;
      ctx.lineWidth = Math.max(2, d * 0.11);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x + d * 0.27, cy + d * 0.02);
      ctx.lineTo(x + d * 0.44, cy + d * 0.2);
      ctx.lineTo(x + d * 0.74, cy - d * 0.17);
      ctx.stroke();
      ctx.fillStyle = textColor;
      ctx.textAlign = "left";
      ctx.fillText(b, x + d + textGap, cy + 1);
    };
    const widths = e.bullets.map((b) => d + textGap + ctx.measureText(b).width);
    if (L.bulletsMode === "row") {
      const gapItem = Math.round(z.bullet * 1.6);
      const tw = widths.reduce((a, b) => a + b, 0) + gapItem * (e.bullets.length - 1);
      let x = Math.round((W - tw) / 2);
      const cy = y + z.rowBullets / 2;
      e.bullets.forEach((b, i) => { drawItem(b, x, cy); x += widths[i] + gapItem; });
    } else {
      const rowH = Math.round(z.bullet * 1.75);
      const x = Math.round((W - Math.max(...widths)) / 2);
      e.bullets.forEach((b, i) => drawItem(b, x, y + rowH * i + rowH / 2));
    }
    y += z.rowBullets + z.gap;
  }

  // Row 2 — price block + CTA (side by side, or stacked when they do not fit)
  if (z.rowMain > 0) {
    const priceBlock = e.price ? Math.round(z.price * 1.25) : 0;
    const ctaRect = e.cta ? ctaGeometry(ctx, e.cta, z, preset) : null;
    const stacked = L.mainMode === "stack";
    const priceCy = stacked ? y + priceBlock / 2 : y + z.rowMain / 2;
    const ctaCy = stacked ? y + priceBlock + z.gap + (z.rowMain - priceBlock - z.gap) / 2 : y + z.rowMain / 2;

    if (e.price) {
      const cw = priceClusterWidth(ctx, e, z, preset);
      let x = stacked || !e.cta ? Math.round((W - cw) / 2) : sx;
      ctx.textAlign = "left";
      if (e.oldPrice) {
        ctx.font = `500 ${z.old}px ${fam(preset.bodyFont)}`;
        const ow = ctx.measureText(e.oldPrice).width;
        ctx.fillStyle = textColor;
        ctx.globalAlpha = 0.75;
        ctx.fillText(e.oldPrice, x, priceCy + z.price * 0.12);
        ctx.strokeStyle = textColor;
        ctx.lineWidth = Math.max(2, z.old * 0.08);
        ctx.beginPath();
        ctx.moveTo(x - 4, priceCy + z.price * 0.12);
        ctx.lineTo(x + ow + 4, priceCy + z.price * 0.12);
        ctx.stroke();
        ctx.globalAlpha = 1;
        x += ow + Math.round(z.old * 0.7);
      }
      ctx.font = `800 ${z.price}px ${fam(preset.displayFont)}`;
      ctx.fillStyle = textColor;
      ctx.fillText(e.price, x, priceCy);
      x += ctx.measureText(e.price).width + Math.round(z.price * 0.35);
      if (e.discount) {
        ctx.font = `800 ${z.badge}px ${fam(preset.displayFont)}`;
        const padX = Math.round(z.badge * 0.7);
        const bw = Math.round(ctx.measureText(e.discount).width + padX * 2);
        const bh = Math.round(z.badge * 1.9);
        // inverted chip: stands apart from the accent CTA
        ctx.fillStyle = textColor;
        roundRect(ctx, x, priceCy - bh / 2, bw, bh, Math.round(bh * 0.28));
        ctx.fill();
        ctx.fillStyle = textColor === "#FFFFFF" ? "#111111" : "#FFFFFF";
        ctx.textAlign = "center";
        ctx.fillText(e.discount, x + bw / 2, priceCy + 1);
        ctx.textAlign = "left";
      }
    }
    if (ctaRect && e.cta) {
      const ctaX = e.price && !stacked ? W - sx - ctaRect.w : Math.round((W - ctaRect.w) / 2);
      drawCta(ctx, e.cta, ctaX, Math.round(ctaCy - ctaRect.h / 2), ctaRect, accent, ctaText, preset, z);
    }
    y += z.rowMain + z.gap;
  }

  // Row 3 — offer date / urgency line, exactly as typed. The accent is used only when
  // it is readable on the pixels actually behind this line.
  if (e.urgency) {
    const cy = y + z.rowUrg / 2;
    ctx.font = `700 ${z.urg}px ${fam(preset.bodyFont)}`;
    const local = zoneLum(ctx, Math.round(W * 0.2), Math.round(y), Math.round(W * 0.6), z.rowUrg);
    const fallbackInk = contrast(1, local) >= contrast(0.004, local) ? "#FFFFFF" : "#111111";
    ctx.fillStyle = contrast(accentLum, local) >= 4.5 ? accent : fallbackInk;
    ctx.textAlign = "center";
    ctx.fillText(e.urgency, W / 2, cy + 1, innerW);
    y += z.rowUrg + z.gap;
  }

  // Row 4 — fine print (left/centre) + the user's real logo (right)
  if (z.rowFoot > 0) {
    footY = y + z.rowFoot / 2;
    const logoOn = !!logoImg && logoW > 0;
    if (e.finePrint) {
      ctx.font = `400 ${z.fine}px ${fam(preset.bodyFont)}`;
      ctx.fillStyle = textColor;
      ctx.globalAlpha = 0.72;
      ctx.textAlign = logoOn ? "left" : "center";
      const fp = e.finePrint;
      const maxFp = logoOn ? innerW - logoW - Math.round(W * 0.03) : innerW;
      if (ctx.measureText(fp).width > maxFp) {
        // wrap onto a second line rather than cut the text
        const words = fp.split(" ");
        let l1 = "";
        for (const w of words) {
          if (ctx.measureText((l1 + " " + w).trim()).width > maxFp) break;
          l1 = (l1 + " " + w).trim();
        }
        const l2 = fp.slice(l1.length).trim();
        ctx.fillText(l1, logoOn ? sx : W / 2, footY - z.fine * 0.6);
        ctx.fillText(l2, logoOn ? sx : W / 2, footY + z.fine * 0.7);
        warnings.push("Fine print wrapped onto two lines.");
      } else {
        ctx.fillText(fp, logoOn ? sx : W / 2, footY + 1);
      }
      ctx.globalAlpha = 1;
    }
    if (logoOn && logoImg) {
      const corner = opts.logoCorner ?? "br";
      const lx = corner === "bc" ? Math.round((W - logoW) / 2) : corner === "bl" ? sx : W - sx - logoW;
      const ly = Math.round(footY - logoH / 2);
      drawLogo(ctx, logoImg, lx, ly, logoW, logoH, zoneLum(ctx, lx, ly, logoW, logoH));
    }
  }

  return {
    buffer: canvas.toBuffer("image/jpeg", 92),
    accent,
    textColor,
    zoneFrac,
    warnings,
    layout: { bullets: L.bulletsMode, main: L.mainMode, scale: s },
    drawn: e,
  };
}

// ── helpers: measuring + CTA + logo ──────────────────────────────────────────
function bulletsRowWidth(ctx: Ctx, e: PosterExtras, z: Sizes, preset: PosterPreset): number {
  if (!e.bullets?.length) return 0;
  ctx.font = `600 ${z.bullet}px ${fam(preset.bodyFont)}`;
  const d = Math.round(z.bullet * 1.35);
  const w = e.bullets.map((b) => d + Math.round(z.bullet * 0.5) + ctx.measureText(b).width);
  return w.reduce((a, b) => a + b, 0) + Math.round(z.bullet * 1.6) * (e.bullets.length - 1);
}
function priceClusterWidth(ctx: Ctx, e: PosterExtras, z: Sizes, preset: PosterPreset): number {
  if (!e.price) return 0;
  let w = 0;
  if (e.oldPrice) {
    ctx.font = `500 ${z.old}px ${fam(preset.bodyFont)}`;
    w += ctx.measureText(e.oldPrice).width + Math.round(z.old * 0.7);
  }
  ctx.font = `800 ${z.price}px ${fam(preset.displayFont)}`;
  w += ctx.measureText(e.price).width;
  if (e.discount) {
    w += Math.round(z.price * 0.35);
    ctx.font = `800 ${z.badge}px ${fam(preset.displayFont)}`;
    w += ctx.measureText(e.discount).width + Math.round(z.badge * 1.4);
  }
  return w;
}
function ctaGeometry(ctx: Ctx, text: string, z: Sizes, preset: PosterPreset): { w: number; h: number; padX: number } {
  ctx.font = `800 ${z.cta}px ${fam(preset.displayFont)}`;
  ctx.letterSpacing = preset.ctaLook === "gradient" ? `${(preset.tracking * 0.4 * z.cta).toFixed(1)}px` : "0px";
  const padX = Math.round(z.cta * 1.5);
  const w = Math.round(ctx.measureText(text).width + padX * 2);
  ctx.letterSpacing = "0px";
  return { w, h: Math.round(z.cta * 2.3), padX };
}
function drawCta(
  ctx: Ctx, text: string, x: number, y: number,
  g: { w: number; h: number; padX: number }, accent: string, ctaText: string, preset: PosterPreset, z: Sizes
): void {
  const look: CtaLook = preset.ctaLook;
  const r = Math.round(g.h / 2);
  const flatLight = look === "flatLight";
  const fill = flatLight ? "#FFF8E7" : accent;
  ctx.save();
  if (look === "glow" || look === "gradient") {
    ctx.shadowColor = accent;
    ctx.shadowBlur = Math.round(z.cta * 1.1);
  }
  if (look === "gradient") {
    const gr = ctx.createLinearGradient(0, y, 0, y + g.h);
    gr.addColorStop(0, shade(accent, 0.14));
    gr.addColorStop(1, shade(accent, -0.12));
    ctx.fillStyle = gr;
  } else {
    ctx.fillStyle = fill;
  }
  roundRect(ctx, x, y, g.w, g.h, r);
  ctx.fill();
  if (look === "glow") ctx.fill(); // second pass strengthens the halo
  ctx.restore();
  if (look === "gradient") {
    // glossy top highlight
    ctx.save();
    roundRect(ctx, x, y, g.w, g.h, r);
    ctx.clip();
    const hl = ctx.createLinearGradient(0, y, 0, y + g.h * 0.5);
    hl.addColorStop(0, "rgba(255,255,255,0.35)");
    hl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hl;
    ctx.fillRect(x, y, g.w, g.h * 0.5);
    ctx.restore();
  }
  ctx.font = `800 ${z.cta}px ${fam(preset.displayFont)}`;
  ctx.letterSpacing = look === "gradient" ? `${(preset.tracking * 0.4 * z.cta).toFixed(1)}px` : "0px";
  ctx.fillStyle = flatLight ? "#111111" : ctaText;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(look === "gradient" ? text.toUpperCase() : text, x + g.w / 2, y + g.h / 2 + 1);
  ctx.letterSpacing = "0px";
  ctx.textAlign = "left";
}
function drawLogo(
  ctx: Ctx, logo: import("@napi-rs/canvas").Image, x: number, y: number, w: number, h: number, slotLum: number
): void {
  // Real uploaded logo, drawn as-is. A cut-out (transparent) logo on a dark slot
  // becomes a white silhouette; a flat/opaque logo is never silhouetted (that is
  // the white-rectangle bug) — it gets a soft light pad if the slot is dark.
  try {
    const off = createCanvas(w, h);
    const o = off.getContext("2d");
    o.drawImage(logo, 0, 0, w, h);
    const d = o.getImageData(0, 0, w, h).data;
    let t = 0, n = 0;
    const stride = Math.max(1, Math.floor((w * h) / 4000));
    for (let i = 0; i < w * h; i += stride) { if (d[i * 4 + 3] < 240) t++; n++; }
    const shaped = n > 0 && t / n > 0.06;
    const dark = slotLum < 0.5;
    if (shaped && dark) {
      o.globalCompositeOperation = "source-in";
      o.fillStyle = "#FFFFFF";
      o.fillRect(0, 0, w, h);
      ctx.drawImage(off, x, y, w, h);
    } else {
      if (!shaped && dark) {
        const g = ctx.createRadialGradient(x + w / 2, y + h / 2, h * 0.1, x + w / 2, y + h / 2, Math.max(w, h) * 0.8);
        g.addColorStop(0, "rgba(255,255,255,0.5)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - w * 0.4, y - h * 0.8, w * 1.8, h * 2.6);
      }
      ctx.drawImage(logo, x, y, w, h);
    }
  } catch {
    /* logo is best-effort */
  }
}
