import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import path from "path";
import { ARCHETYPE_CONFIGS, LOGO_WIDTH_MIN, LOGO_WIDTH_MAX, type ArchetypeConfig, type Corner } from "./layout-archetypes";
import { stripChecks } from "./resolved-brief";
import { planLayout, PlacementError, type FracBox, type TextItem } from "./placement";

// Deterministic display-typography rendering. Ideogram makes only the text-free
// background; here Sharp/canvas draws the headline + subhead + checklist + CTA +
// logo, placed by an ARCHETYPE CONFIG (lib/layout-archetypes.ts). No opaque panel
// — contrast is guaranteed by a feathered gradient SCRIM applied only when the
// sampled background under the text zone fails WCAG 4.5:1. When no archetype is
// passed we fall back to HERO_LEFT, reproducing the pre-Phase-2 split so the
// screenshot path never regresses.

let fontReady = false;
let hasDisplayFace = false; // true once a heavy Fraunces (Black/ExtraBold) is registered
function ensureFont(): void {
  if (fontReady) return;
  const reg = (file: string, family: string): boolean => {
    try {
      GlobalFonts.registerFromPath(path.join(process.cwd(), "fonts", file), family);
      return true;
    } catch {
      return false; // file absent → silent fall-back to a generic serif
    }
  };
  // Body / default face.
  reg("Fraunces.ttf", "Fraunces");
  // Heavy DISPLAY face for the HERO_TYPE headline (spec: extra-bold). @napi-rs/canvas
  // does NOT synthesize faux-bold, so weight 800 only renders heavy when a real
  // heavy TTF is registered. Register it under its OWN family ("Fraunces Display")
  // and route headlines to it via familyFor() — so a single-weight body font can
  // never quietly flatten the headline back to mid-weight. First file that exists
  // wins; if none are present we fall back to the body face (still correct, just
  // not as heavy — flagged in the Phase-2 report).
  for (const f of ["Fraunces-Black.ttf", "Fraunces-ExtraBold.ttf", "Fraunces-Bold.ttf"]) {
    if (reg(f, "Fraunces Display")) {
      hasDisplayFace = true;
      break;
    }
  }
  fontReady = true;
}

export interface SplitTextPalette {
  bg: string;
  accent: string;
  text: string;
}

export type Box = { x: number; y: number; w: number; h: number }; // % of the canvas
export type Layers = Partial<Record<"headline" | "subhead" | "logo" | "button", Box>>;

export interface SplitTextOptions {
  headlineScale?: number; // "make the headline bigger" (1 = the archetype's size)
  onLayout?: (layers: Layers) => void; // where each text layer landed, for the reveal animation
  textSide: "left" | "right";
  headline: string;
  subhead: string;
  cta?: string | null; // empty = no button
  productBox?: FracBox; // set → text goes only above/below the product
  palette: SplitTextPalette;
  logo?: Buffer; // brand logo — drawn small in the archetype's slot, never by Ideogram
  logoCorner?: Corner; // override the archetype slot (e.g. a "move logo top-left" edit)
  archetype?: ArchetypeConfig; // resolved config; defaults to HERO_LEFT (back-compat)
  benefits?: string[]; // checklist items (TEXT_HEAVY / HERO_TYPE)
  price?: string;
  discount?: string;
}

type Ctx = import("@napi-rs/canvas").SKRSContext2D;

const SERIF = "Fraunces, Georgia, 'Times New Roman', serif";
const DISPLAY = "'Fraunces Display', Fraunces, Georgia, 'Times New Roman', serif";

// Headlines at weight ≥700 use the heavy DISPLAY face when one was registered;
// everything else (subhead, checklist, CTA, and headlines on lighter archetypes)
// stays on the body SERIF. Guarantees HERO_TYPE reads as extra-bold.
function familyFor(weight: number): string {
  return weight >= 700 && hasDisplayFace ? DISPLAY : SERIF;
}

// ── color helpers ────────────────────────────────────────────────────────────
function rgbOf(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  if (h.length < 6) return [128, 128, 128];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

// WCAG relative luminance from 0..255 channels.
function relLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrastRatio(l1: number, l2: number): number {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}
function isLight(hex: string): boolean {
  const [r, g, b] = rgbOf(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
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

// Average relative luminance of a background region. Reads one getImageData for
// the zone and averages a strided subsample. HARD FALLBACK: any failure returns
// null so the caller forces the scrim (readability must never depend on this).
function zoneLuminance(ctx: Ctx, x: number, y: number, w: number, h: number, W: number, H: number): number | null {
  try {
    const zx = Math.max(0, Math.floor(x));
    const zy = Math.max(0, Math.floor(y));
    const zw = Math.max(1, Math.min(Math.floor(w), W - zx));
    const zh = Math.max(1, Math.min(Math.floor(h), H - zy));
    const data = ctx.getImageData(zx, zy, zw, zh).data;
    const stride = Math.max(1, Math.floor((zw * zh) / 1600)); // ~1600 samples max
    let sum = 0;
    let n = 0;
    for (let i = 0; i < zw * zh; i += stride) {
      const p = i * 4;
      sum += relLuminance(data[p], data[p + 1], data[p + 2]);
      n++;
    }
    return n ? sum / n : null;
  } catch {
    return null;
  }
}

// A feathered radial scrim — never a hard-edged card. Darkens (or lightens) the
// text zone just enough for the copy to read.
function drawScrim(ctx: Ctx, cx: number, cy: number, radius: number, dark: boolean, maxDarkness: number): void {
  const c = dark ? "0,0,0" : "255,255,255";
  const g = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius);
  g.addColorStop(0, `rgba(${c},${maxDarkness})`);
  g.addColorStop(0.6, `rgba(${c},${maxDarkness * 0.7})`);
  g.addColorStop(1, `rgba(${c},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

// ── text helpers ─────────────────────────────────────────────────────────────
function titleCase(s: string): string {
  return s.replace(/\w\S*/g, (t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());
}
function applyCase(s: string, c: ArchetypeConfig["headline"]["case"]): string {
  if (c === "upper") return s.toUpperCase();
  if (c === "title") return titleCase(s);
  return s;
}

function wrap(ctx: Ctx, text: string, font: string, maxW: number): string[] {
  ctx.font = font;
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = t;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}
function widest(ctx: Ctx, lines: string[], font: string): number {
  ctx.font = font;
  return lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
}

// Size the headline.
//  • "fixed"  → start at the scaleFrac cap and shrink until it fits the column.
//  • "fill"   → GROW the type so the longest line spans the column (the HERO_TYPE
//    display look). The bug this replaces: the old loop was capped at
//    scaleFrac*refDim, so a short headline like "LEVEL UP" returned the cap the
//    moment it fit — landing far below the column width instead of filling it.
//    Now "fill" searches up to a generous ceiling and keeps the largest size whose
//    widest line still sits inside the column (colW = archetype block width, ≈0.88·W
//    for HERO_TYPE → naturally within the 85–92% canvas-width band) at ≤ maxLines.
function sizeHeadline(
  ctx: Ctx,
  text: string,
  cfg: ArchetypeConfig["headline"],
  colW: number,
  refDim: number
): { size: number; lines: string[] } {
  const family = familyFor(cfg.weight);
  const font = (px: number) => `${cfg.weight} ${px}px ${family}`;
  const floor = Math.round(refDim * 0.03);
  // "fill" ignores the scaleFrac cap and reaches for the column edge; "fixed"
  // treats scaleFrac as the ceiling and only shrinks.
  const ceil =
    cfg.fit === "fill"
      ? Math.round(refDim * 0.72) // generous display ceiling; colW/maxLines bound it
      : Math.round(cfg.scaleFrac * refDim);
  for (let px = ceil; px >= floor; px -= 2) {
    const lines = wrap(ctx, text, font(px), colW);
    if (lines.length <= cfg.maxLines && widest(ctx, lines, font(px)) <= colW) {
      return { size: px, lines };
    }
  }
  return { size: floor, lines: wrap(ctx, text, font(floor), colW).slice(0, cfg.maxLines) };
}

// A white silhouette of the logo (for dark slots). Draws the logo into an
// offscreen canvas, then "source-in" fills it white — keeps the shape, drops the
// colour. ONLY valid for a logo with real transparency: on a flat/opaque logo
// every pixel is opaque, so source-in fills the ENTIRE box white → the blank
// white rectangle bug. Callers must gate this behind logoHasAlpha().
function whiteLogo(logoImg: import("@napi-rs/canvas").Image, w: number, h: number) {
  const off = createCanvas(w, h);
  const octx = off.getContext("2d");
  octx.drawImage(logoImg, 0, 0, w, h);
  octx.globalCompositeOperation = "source-in";
  octx.fillStyle = "#FFFFFF";
  octx.fillRect(0, 0, w, h);
  return off;
}

// Does the logo carry meaningful transparency (a shaped/cut-out PNG) rather than
// being a flat rectangle (opaque PNG/JPG)? We sample the alpha channel; if a real
// share of pixels are see-through the shape is genuine and can be silhouetted.
// A flat logo returns false → we NEVER white-fill it (that produced the white box).
function logoHasAlpha(logoImg: import("@napi-rs/canvas").Image, w: number, h: number): boolean {
  try {
    const off = createCanvas(w, h);
    const octx = off.getContext("2d");
    octx.drawImage(logoImg, 0, 0, w, h);
    const data = octx.getImageData(0, 0, w, h).data;
    const total = w * h;
    const stride = Math.max(1, Math.floor(total / 4000));
    let transparent = 0;
    let n = 0;
    for (let i = 0; i < total; i += stride) {
      if (data[i * 4 + 3] < 240) transparent++;
      n++;
    }
    return n > 0 && transparent / n > 0.06; // >6% see-through → a real cut-out logo
  } catch {
    return false; // if we can't tell, treat as flat → draw original, never a white box
  }
}

// Draw a small check icon at (x, midY), sized to `s`. Icon-only — the strings
// carry no checkmark characters.
function drawCheck(ctx: Ctx, x: number, midY: number, s: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.12);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + s * 0.15, midY);
  ctx.lineTo(x + s * 0.42, midY + s * 0.28);
  ctx.lineTo(x + s * 0.85, midY - s * 0.3);
  ctx.stroke();
}

export async function drawSplitAdText(image: Buffer, opts: SplitTextOptions): Promise<Buffer> {
  ensureFont();
  const img = await loadImage(image);
  const W = img.width;
  const H = img.height;
  const refDim = Math.min(W, H);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);

  const cfg = opts.archetype ?? ARCHETYPE_CONFIGS.HERO_LEFT;
  if (opts.productBox) {
    await drawAroundProduct(ctx, W, H, cfg, opts, opts.productBox);
    return canvas.toBuffer("image/jpeg", 92);
  }
  const safeX = Math.round(W * 0.05);
  const safeY = Math.round(H * 0.05);
  const textColor = opts.palette.text || (isLight(opts.palette.bg) ? "#171713" : "#FFFFFF");
  const accent = opts.palette.accent;
  const ctaTextColor = isLight(accent) ? "#171713" : "#FFFFFF";

  // ── text column geometry (mirror to the right half for side-aware archetypes)
  const colW = Math.round(cfg.block.widthFrac * W);
  const baseX = Math.round(cfg.block.xFrac * W);
  const onRight = cfg.block.sideAware && opts.textSide === "right";
  const colX = onRight ? Math.max(safeX, W - baseX - colW) : baseX;
  const align: "left" | "center" | "right" = cfg.block.hAlign;
  // x at which text is drawn given the alignment.
  const textX = align === "center" ? colX + colW / 2 : align === "right" ? colX + colW : colX;

  ctx.textBaseline = "top";

  // ── size everything ──────────────────────────────────────────────────────
  const head = applyCase(opts.headline, cfg.headline.case);
  const { size: hSize, lines: hLines } = sizeHeadline(
    ctx, head, { ...cfg.headline, scaleFrac: cfg.headline.scaleFrac * (opts.headlineScale ?? 1), fit: opts.headlineScale ? "fixed" : cfg.headline.fit }, colW, refDim
  );
  const hFont = `${cfg.headline.weight} ${hSize}px ${familyFor(cfg.headline.weight)}`;
  const hLineH = Math.round(hSize * cfg.headline.lineHeight);

  const sSize = cfg.subhead ? Math.round(cfg.subhead.scaleFrac * refDim) : 0;
  const sFont = `400 ${sSize}px ${SERIF}`;
  const sLines = cfg.subhead && opts.subhead ? wrap(ctx, opts.subhead, sFont, colW).slice(0, cfg.subhead.maxLines) : [];
  const sLineH = Math.round(sSize * (cfg.subhead?.lineHeight ?? 1.3));

  const benefits = (opts.benefits ?? []).map((b) => stripChecks(b)).filter(Boolean);
  const clSize = cfg.checklist
    ? Math.max(Math.round(cfg.checklist.scaleFrac * refDim), Math.round(28 * (refDim / 1080)))
    : 0;
  const clItems = cfg.checklist ? benefits.slice(0, cfg.checklist.maxItems) : [];
  const clLineH = Math.round(clSize * 1.7);

  const priceStr = [opts.price, opts.discount].filter(Boolean).join("  ");
  const pSize = priceStr ? Math.round((cfg.price?.scaleFrac ?? 0.045) * refDim) : 0;
  const pLineH = Math.round(pSize * 1.3);

  const cta = opts.cta?.trim();
  const ctaSize = Math.round(cfg.cta.scaleFrac * refDim);
  const ctaH = Math.round(ctaSize * 2.4);
  const ctaFlow = cfg.cta.place === "flow";

  const gapHS = Math.round(refDim * 0.028);
  const gapMinor = Math.round(refDim * 0.022);

  const blockH =
    hLines.length * hLineH +
    (sLines.length ? gapHS + sLines.length * sLineH : 0) +
    (clItems.length ? gapMinor + clItems.length * clLineH : 0) +
    (priceStr ? gapMinor + pLineH : 0) +
    (cta && ctaFlow ? gapHS + ctaH : 0);

  // Vertical anchor from the config, clamped inside the safe zone.
  const availTop = safeY;
  const availBot = H - safeY;
  let top: number;
  if (cfg.block.vAlign === "top") top = Math.round(cfg.block.yFrac * H);
  else if (cfg.block.vAlign === "bottom") top = Math.round(cfg.block.yFrac * H - blockH);
  else top = Math.round(cfg.block.yFrac * H - blockH / 2);
  top = Math.max(availTop, Math.min(top, availBot - blockH));

  // ── SCRIM: sample the bg under the block; gate on WCAG 4.5:1 ───────────────
  if (cfg.scrim.enabled) {
    const zx = align === "center" ? colX : Math.min(colX, textX) - safeX * 0.4;
    const bgLum = zoneLuminance(ctx, zx, top, colW, blockH, W, H);
    const [tr, tg, tb] = rgbOf(textColor);
    const textLum = relLuminance(tr, tg, tb);
    const needScrim = bgLum === null || contrastRatio(textLum, bgLum) < 4.5;
    if (needScrim) {
      const dark = textLum > 0.4; // light text → darken behind it
      const cx = align === "center" ? colX + colW / 2 : colX + colW * 0.45;
      const cy = top + blockH / 2;
      const radius = Math.max(colW, blockH) * 0.72 + refDim * 0.06;
      drawScrim(ctx, cx, cy, radius, dark, cfg.scrim.maxDarkness);
    }
  }

  const layers: Layers = {};
  const box = (x: number, y: number, w: number, h: number): Box => ({
    x: (Math.max(0, x) / W) * 100, y: (Math.max(0, y) / H) * 100,
    w: (Math.min(w, W) / W) * 100, h: (Math.min(h, H) / H) * 100,
  });

  // ── draw headline ──────────────────────────────────────────────────────────
  ctx.fillStyle = textColor;
  ctx.font = hFont;
  ctx.textAlign = align;
  layers.headline = box(colX - safeX * 0.5, top - hLineH * 0.15, colW + safeX, hLines.length * hLineH + hLineH * 0.3);
  for (const ln of hLines) {
    ctx.fillText(ln, textX, top);
    top += hLineH;
  }

  const detailTop = top;
  // subhead
  if (sLines.length) {
    top += gapHS;
    ctx.font = sFont;
    ctx.fillStyle = textColor;
    for (const ln of sLines) {
      ctx.fillText(ln, textX, top);
      top += sLineH;
    }
  }

  // checklist (icon-only checks; strings carry none)
  if (clItems.length) {
    top += gapMinor;
    ctx.font = `500 ${clSize}px ${SERIF}`;
    ctx.textAlign = "left";
    const startX = align === "center" ? colX + colW / 2 - colW * 0.4 : colX;
    for (const item of clItems) {
      drawCheck(ctx, startX, top + clSize * 0.5, clSize, accent);
      ctx.fillStyle = textColor;
      ctx.fillText(item, startX + clSize * 1.25, top + clSize * 0.12);
      top += clLineH;
    }
    ctx.textAlign = align;
  }

  // price / discount
  if (priceStr) {
    top += gapMinor;
    ctx.font = `700 ${pSize}px ${SERIF}`;
    ctx.fillStyle = textColor;
    ctx.fillText(priceStr, textX, top);
    top += pLineH;
  }

  if (top > detailTop) layers.subhead = box(colX - safeX * 0.5, detailTop, colW + safeX, top - detailTop);

  // ── CTA pill ────────────────────────────────────────────────────────────────
  let ctaRect: { x: number; y: number; w: number; h: number } | null = null;
  if (cta) {
    ctx.font = `600 ${ctaSize}px ${SERIF}`;
    const padX = Math.round(ctaSize * 1.2);
    const textW = ctx.measureText(cta).width;
    const pillW = Math.min(colW, Math.round(textW + padX * 2));
    let pillX: number;
    let pillY: number;
    if (ctaFlow) {
      top += gapHS;
      pillY = top;
      pillX = align === "center" ? colX + (colW - pillW) / 2 : align === "right" ? colX + colW - pillW : colX;
    } else {
      pillY = H - safeY - ctaH;
      if (cfg.cta.place === "bottomCenter") pillX = Math.round((W - pillW) / 2);
      else if (cfg.cta.place === "bottomRight") pillX = W - safeX - Math.round(W * 0.04) - pillW;
      else pillX = safeX + Math.round(W * 0.04);
    }
    ctaRect = { x: pillX, y: pillY, w: pillW, h: ctaH };
    layers.button = box(pillX - 6, pillY - 6, pillW + 12, ctaH + 12);
    roundRect(ctx, pillX, pillY, pillW, ctaH, Math.round(ctaH / 2));
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = ctaTextColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(cta, pillX + padX, pillY + Math.round(ctaH / 2) + 1);
    ctx.textBaseline = "top";
  }

  // ── logo slot: white on dark zones, original on light, scrim-pad on mid ─────
  if (opts.logo) {
    try {
      const logoImg = await loadImage(opts.logo);
      const widthFrac = Math.min(LOGO_WIDTH_MAX, Math.max(LOGO_WIDTH_MIN, cfg.logoSlot.widthFrac));
      const logoW = Math.round(W * widthFrac);
      const logoH = Math.round((logoImg.height / logoImg.width) * logoW);
      const m = safeX + Math.round(W * 0.04); // safe zone + 4% corner exclusion
      const corner = opts.logoCorner ?? cfg.logoSlot.corner;
      const lx =
        corner === "bc"
          ? Math.round((W - logoW) / 2)
          : corner === "tr" || corner === "br"
          ? W - m - logoW
          : m;
      let ly = corner === "tl" || corner === "tr" ? m : H - m - logoH;

      // Never overlap the CTA pill: if the slot collides with it, lift the logo
      // to sit just above the pill (with a gap).
      if (ctaRect) {
        const gap = Math.round(H * 0.02);
        const hitX = lx < ctaRect.x + ctaRect.w + gap && lx + logoW + gap > ctaRect.x;
        const hitY = ly < ctaRect.y + ctaRect.h + gap && ly + logoH + gap > ctaRect.y;
        if (hitX && hitY) ly = Math.max(safeY, ctaRect.y - gap - logoH);
      }

      layers.logo = box(lx - 6, ly - 6, logoW + 12, logoH + 12);

      // Sample the slot region on the COMPOSITED bg, before drawing the logo.
      const slotLum = zoneLuminance(ctx, lx, ly, logoW, logoH, W, H);
      const dark = slotLum === null || slotLum < 0.5; // dark slot → needs a light logo
      const shaped = logoHasAlpha(logoImg, logoW, logoH);

      if (shaped) {
        // A real cut-out logo: silhouette to white on dark slots, keep the
        // original on light slots. Ambiguous mid-tone → a SOFT feathered scrim.
        if (slotLum !== null && slotLum >= 0.42 && slotLum <= 0.6) {
          drawScrim(ctx, lx + logoW / 2, ly + logoH / 2, Math.max(logoW, logoH) * 0.95, dark, 0.28);
        }
        if (dark) ctx.drawImage(whiteLogo(logoImg, logoW, logoH), lx, ly, logoW, logoH);
        else ctx.drawImage(logoImg, lx, ly, logoW, logoH);
      } else {
        // A flat/opaque logo: NEVER silhouette (that is the white-rectangle bug).
        // Draw it as-is; if the slot is dark or muddy, lay a SOFT feathered light
        // pad behind it (a scrim dot, never a hard card) so it stays legible.
        if (dark || (slotLum !== null && slotLum <= 0.6)) {
          drawScrim(ctx, lx + logoW / 2, ly + logoH / 2, Math.max(logoW, logoH) * 1.05, false, 0.5);
        }
        ctx.drawImage(logoImg, lx, ly, logoW, logoH);
      }
    } catch {
      /* logo drawing is best-effort */
    }
  }

  opts.onLayout?.(layers);
  return canvas.toBuffer("image/jpeg", 92);
}

// Product-aware layout: same faces and colours, but every element (text, button, logo)
// sits in the free space above or below the product. Throws PlacementError if it cannot.
async function drawAroundProduct(
  ctx: Ctx,
  W: number,
  H: number,
  cfg: ArchetypeConfig,
  opts: SplitTextOptions,
  productBox: FracBox
): Promise<void> {
  const ref = Math.min(W, H);
  const min = Math.round(ref * 0.024);
  const product = { x: productBox.x * W, y: productBox.y * H, w: productBox.w * W, h: productBox.h * H };
  const align = cfg.block.hAlign === "left" ? "left" : "center";
  const safeX = Math.round(W * 0.05);

  const weights: Record<string, number> = { headline: cfg.headline.weight, price: 700, cta: 600 };
  const font = (id: string, px: number) => {
    const weight = weights[id] ?? 400;
    return `${weight} ${px}px ${id === "headline" ? familyFor(weight) : SERIF}`;
  };
  const items: TextItem[] = [];
  const add = (id: string, text: string | null | undefined, frac: number, maxLines: number, lineHeight: number, extra?: Partial<TextItem>) => {
    const value = (text ?? "").trim();
    if (value) items.push({ id, text: value, size: Math.round(ref * frac), min, maxLines, lineHeight, ...extra });
  };
  add("headline", applyCase(opts.headline, cfg.headline.case), 0.085 * (opts.headlineScale ?? 1), cfg.headline.maxLines, cfg.headline.lineHeight, { min: Math.round(ref * 0.042) });
  add("subhead", opts.subhead, 0.032, 2, 1.3);
  (opts.benefits ?? []).map(stripChecks).filter(Boolean).slice(0, 3).forEach((b, i) => add(`benefit${i}`, `• ${b}`, 0.028, 1, 1.3));
  add("price", [opts.price, opts.discount].filter(Boolean).join("  "), 0.04, 1, 1.3);
  add("cta", opts.cta, 0.028, 1, 2.4, { padX: 1.2 });

  const plan = planLayout({ w: W, h: H }, product, items, (id, text, size) => {
    ctx.font = font(id, size);
    return ctx.measureText(text).width;
  });
  if (!plan) throw new PlacementError();

  const layers: Layers = {};
  const box = (x: number, y: number, w: number, h: number): Box => ({ x: (x / W) * 100, y: (y / H) * 100, w: (w / W) * 100, h: (h / H) * 100 });
  const ink = (y: number, h: number) => {
    const bg = zoneLuminance(ctx, safeX, y, W - safeX * 2, h, W, H) ?? 0;
    return contrastRatio(1, bg) >= contrastRatio(0.009, bg) ? "#FFFFFF" : "#171713";
  };

  ctx.textBaseline = "middle";
  for (const el of plan) {
    const x = align === "center" ? (W - el.w) / 2 : safeX;
    ctx.font = font(el.id, el.size);
    ctx.textAlign = "left";
    if (el.id === "cta") {
      roundRect(ctx, x, el.y, el.w, el.h, el.h / 2);
      ctx.fillStyle = opts.palette.accent;
      ctx.fill();
      ctx.fillStyle = isLight(opts.palette.accent) ? "#171713" : "#FFFFFF";
      ctx.fillText(el.lines[0], x + el.size * 1.2, el.y + el.h / 2 + 1);
      layers.button = box(x, el.y, el.w, el.h);
      continue;
    }
    ctx.fillStyle = ink(el.y, el.h);
    const lineH = el.h / el.lines.length;
    el.lines.forEach((line, i) => {
      const lx = align === "center" ? (W - ctx.measureText(line).width) / 2 : safeX;
      ctx.fillText(line, lx, el.y + lineH * (i + 0.5));
    });
    const key = el.id === "headline" ? "headline" : "subhead";
    const prev = layers[key];
    const next = box(x, el.y, el.w, el.h);
    layers[key] = prev
      ? { x: Math.min(prev.x, next.x), y: prev.y, w: Math.max(prev.w, next.w), h: next.y + next.h - prev.y }
      : next;
  }

  // Logo: only into a corner that touches neither the product nor the text.
  if (opts.logo) {
    try {
      const logo = await loadImage(opts.logo);
      const w = Math.round(W * Math.min(LOGO_WIDTH_MAX, Math.max(LOGO_WIDTH_MIN, cfg.logoSlot.widthFrac)));
      const h = Math.round((logo.height / logo.width) * w);
      const m = Math.round(W * 0.05);
      const spots: Record<Corner, [number, number]> = {
        br: [W - m - w, H - m - h],
        bl: [m, H - m - h],
        tr: [W - m - w, m],
        tl: [m, m],
        bc: [(W - w) / 2, H - m - h],
      };
      const taken = [
        product,
        ...plan.map((p) => ({ x: align === "center" ? (W - p.w) / 2 : safeX, y: p.y, w: p.w, h: p.h })),
      ];
      const wanted = opts.logoCorner ?? cfg.logoSlot.corner;
      const free = [wanted, "br", "bl", "tr", "tl", "bc"]
        .map((c) => spots[c as Corner])
        .find(([x, y]) => taken.every((t) => x + w <= t.x || x >= t.x + t.w || y + h <= t.y || y >= t.y + t.h));
      if (free) {
        const [x, y] = free;
        ctx.drawImage(logo, x, y, w, h);
        layers.logo = box(x, y, w, h);
      }
    } catch {
      /* logo drawing is best-effort */
    }
  }
  opts.onLayout?.(layers);
}
