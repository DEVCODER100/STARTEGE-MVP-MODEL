import { advisoryNote, isAdvisory } from "./poster-verify";
import sharp from "sharp";
import { createCanvas } from "@napi-rs/canvas";
import { pickStyle, businessKind, AD_STYLES, type AdStyle, type BusinessKind } from "./ad-styles";
import { buildStyledPrompt, ctaFor, hasOffer, fallbackCopy, writeSafeCopy, type Business, type Goal, type Offer } from "./ad-brief-v3";
import { drawPosterExtras, requiredZoneFrac, type PosterExtras } from "./poster-extras";
import { getPosterPreset, type CtaLook } from "./poster-presets";
import { hexToRgb, brightness } from "./dna-color";

// ─────────────────────────────────────────────────────────────────────────────
// Phase 1 ad builder. Pure buffers: the image model and the checker are injected,
// so the whole flow runs on mocks with no network and no spend.
// ─────────────────────────────────────────────────────────────────────────────

export const CANVAS = { w: 1792, h: 2240 }; // 4:5
const PANEL_H = CANVAS.h - CANVAS.w; // 448 = square image + band

export type RenderImage = (req: { prompt: string; resolution: "2048x2048" | "1792x2240"; headline: string; subhead: string; style: AdStyle; colors: [string, string] }) => Promise<Buffer>;
export type CheckText = (image: Buffer, expected: { headline: string; subhead: string }) => Promise<{ ok: boolean; spellingOk: boolean; issues: string[] }>;

export interface CreateAdInput {
  business: Business;
  brand?: Record<string, unknown>; // for category detection
  goal: Goal;
  offer?: Offer;
  colors: [string, string]; // [main, accent]
  logo?: Buffer;
  seed: string;
  avoidStyles?: string[]; // the user's recent style ids
  styleId?: string; // force a style (tests / "try another")
}

export interface CreatedAd {
  image: Buffer; // final, with the text layer (this is the download)
  base: Buffer; // without the text layer, for free re-rendering
  styleId: string;
  presetId: string;
  zoneFrac: number;
  layout: "panel" | "card" | "overlay";
  kind: BusinessKind;
  headline: string;
  subhead: string;
  copySource: "model" | "facts";
  extras: PosterExtras;
  prompt: string;
  imageCalls: number;
  warnings: string[];
  accent?: string; // + ctaLook: needed to re-draw an edit identically
  ctaLook?: CtaLook;
}

// Share of "busy" pixels (edges) in the bottom zone: high means the product intrudes.
export async function zoneBusyness(image: Buffer, zoneFrac: number): Promise<number> {
  const { data, info } = await sharp(image).resize({ width: 256 }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const top = Math.floor(info.height * (1 - zoneFrac));
  let busy = 0, n = 0;
  for (let y = top; y < info.height - 1; y++) {
    for (let x = 0; x < info.width - 1; x++) {
      const i = y * info.width + x;
      if (Math.abs(data[i] - data[i + 1]) + Math.abs(data[i] - data[i + info.width]) > 28) busy++;
      n++;
    }
  }
  return n ? busy / n : 0;
}
const BUSY_LIMIT = 0.03;

function panelColor(tone: AdStyle["panelTone"], main: string): string {
  if (tone === "light") return "#F7F4EE";
  if (tone === "dark") return "#101113";
  return main;
}
async function band(width: number, height: number, color: string): Promise<Buffer> {
  const [r, g, b] = hexToRgb(color);
  return sharp({ create: { width, height, channels: 3, background: { r, g, b } } }).png().toBuffer();
}

// Square (or shrunken) picture on top, solid band below: the text layer cannot cover the picture.
async function composePanel(picture: Buffer, color: string): Promise<Buffer> {
  const meta = await sharp(picture).metadata();
  const square = Math.abs((meta.width ?? 1) - (meta.height ?? 1)) < 4;
  let top: Buffer;
  if (square) {
    top = await sharp(picture).resize(CANVAS.w, CANVAS.w).png().toBuffer();
  } else {
    // a 4:5 picture whose zone was not clear: keep ALL of it, scaled into the top area
    const w = Math.round(CANVAS.w * (CANVAS.w / CANVAS.h));
    const side = Math.floor((CANVAS.w - w) / 2);
    const scaled = await sharp(picture).resize(w, CANVAS.w, { fit: "fill" }).png().toBuffer();
    top = await sharp(scaled).extend({ left: side, right: CANVAS.w - w - side, extendWith: "copy" }).png().toBuffer();
  }
  const bottom = await band(CANVAS.w, PANEL_H, color);
  const FADE = Math.round(CANVAS.w * 0.1);
  const fade = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS.w}" height="${FADE}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="${color}" stop-opacity="0"/><stop offset="0.6" stop-color="${color}" stop-opacity="0.65"/>` +
      `<stop offset="1" stop-color="${color}" stop-opacity="1"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`
  );
  return sharp({ create: { width: CANVAS.w, height: CANVAS.h, channels: 3, background: "#000000" } })
    .composite([
      { input: top, left: 0, top: 0 },
      { input: bottom, left: 0, top: CANVAS.w },
      { input: fade, left: 0, top: CANVAS.w - FADE },
    ])
    .jpeg({ quality: 94 })
    .toBuffer();
}

// Solid rounded card across the reserved zone of a full-bleed picture.
async function composeCard(picture: Buffer, zoneFrac: number, color: string): Promise<Buffer> {
  const zoneH = Math.round(CANVAS.h * zoneFrac);
  const c = createCanvas(CANVAS.w, zoneH);
  const x = c.getContext("2d");
  const m = Math.round(CANVAS.w * 0.025), r = 56;
  x.fillStyle = color;
  x.beginPath();
  x.roundRect(m, 0, CANVAS.w - m * 2, zoneH - m, r);
  x.fill();
  return sharp(picture).resize(CANVAS.w, CANVAS.h, { fit: "cover" })
    .composite([{ input: c.toBuffer("image/png"), left: 0, top: CANVAS.h - zoneH }])
    .jpeg({ quality: 94 })
    .toBuffer();
}

// Offer → the code-drawn fields. The discount chip sits beside a price; with no
// price it joins the offer line, so it is never silently left off the ad.
export function offerToExtras(offer: Offer | undefined, cta: string | null): PosterExtras {
  const price = offer?.price?.trim() || undefined;
  const discount = offer?.discount?.trim() || undefined;
  const date = offer?.date?.trim() || undefined;
  return {
    price,
    oldPrice: offer?.oldPrice,
    discount: price ? discount : undefined,
    urgency: price ? date : [discount, date].filter(Boolean).join("  ·  ") || undefined,
    cta: cta || undefined,
  };
}

export async function createStyledAd(
  input: CreateAdInput,
  deps: { render: RenderImage; check?: CheckText; mockCopy?: boolean }
): Promise<CreatedAd> {
  const { business, goal, offer, colors, seed } = input;
  const warnings: string[] = [];
  const kind = businessKind(input.brand ?? { product: business.product, brand_name: business.name });
  const style = input.styleId ? AD_STYLES[input.styleId] : pickStyle(kind, seed, input.avoidStyles);
  const preset = getPosterPreset(style.presetId);

  const copy = deps.mockCopy ? { ...fallbackCopy(business), source: "facts" as const, rejected: [] } : await writeSafeCopy(business, goal, offer);

  // The factual layer: ONLY what the founder typed, plus a goal-based button.
  const extras = offerToExtras(offer, ctaFor(goal, kind));
  const zoneFrac = style.layout === "panel" ? PANEL_H / CANVAS.h : requiredZoneFrac(extras, preset, !!input.logo);

  // Render; one retry, only for misspelt text (margin problems are reported, not re-bought).
  let picture: Buffer | undefined;
  let prompt = "";
  let imageCalls = 0;
  let retryNote: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    prompt = buildStyledPrompt({ style, business, goal, offer, colors, headline: copy.headline, subhead: copy.subhead, zoneFrac, retryNote });
    picture = await deps.render({ prompt, resolution: style.layout === "panel" ? "2048x2048" : "1792x2240", headline: copy.headline, subhead: copy.subhead, style, colors });
    imageCalls++;
    if (!deps.check) break;
    const v = await deps.check(picture, copy);
    const advisories = v.issues.filter(isAdvisory);
    if (v.issues.length) console.warn("[ad-check]", { attempt, issues: v.issues });
    // At most one retry, shared by spelling and layout advisories. The user is not charged for it.
    if (v.spellingOk && (!advisories.length || attempt === 1)) break;
    if (attempt === 1) warnings.push("The text in the picture may be misspelt — check it before posting.");
    retryNote = [`Spell every letter exactly: "${copy.headline}" and "${copy.subhead}".`, advisoryNote(v.issues)].filter(Boolean).join(" ");
  }

  // Compose the layout so the text layer never sits on the product.
  const color = panelColor(style.panelTone, colors[0]);
  let layout = style.layout;
  let base: Buffer;
  if (layout !== "panel" && (await zoneBusyness(picture!, zoneFrac)) > BUSY_LIMIT) {
    warnings.push("The reserved area was not clear, so the picture was scaled above a solid band.");
    layout = "panel";
  }
  if (layout === "panel") base = await composePanel(picture!, color);
  else if (layout === "card") base = await composeCard(picture!, zoneFrac, color);
  else base = await sharp(picture!).resize(CANVAS.w, CANVAS.h, { fit: "cover" }).jpeg({ quality: 94 }).toBuffer();

  const drawnZone = layout === "panel" ? PANEL_H / CANVAS.h : zoneFrac;
  // Brand accent for button/badges, flipped to black/white if it would vanish into the band.
  const surface = layout === "overlay" ? null : color;
  const accent =
    surface && Math.abs(brightness(hexToRgb(colors[1])) - brightness(hexToRgb(surface))) < 0.25
      ? brightness(hexToRgb(surface)) > 0.5 ? "#111111" : "#FFFFFF"
      : surface ? colors[1] : undefined;
  // A cream button vanishes on a light band → use the filled accent button there.
  const lightSurface = !!surface && brightness(hexToRgb(surface)) > 0.7;
  const ctaLook = lightSurface && preset.ctaLook === "flatLight" ? ("flat" as const) : undefined;
  const drawn = await drawPosterExtras(base, {
    extras, presetId: preset.id, zoneFrac: drawnZone, logo: input.logo, accent, ctaLook,
  });
  warnings.push(...drawn.warnings);
  if (!hasOffer(offer) && (offer?.oldPrice ?? "")) warnings.push("Old price ignored without a price or offer.");

  return {
    image: drawn.buffer, base, styleId: style.id, presetId: preset.id, zoneFrac: drawnZone, layout, kind,
    headline: copy.headline, subhead: copy.subhead, copySource: copy.source, extras: drawn.drawn, prompt, imageCalls, warnings,
    accent, ctaLook,
  };
}
