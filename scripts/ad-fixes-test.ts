/**
 * Tests for the button (CTA) rule and product-aware text placement.
 * Synthetic pictures only: no network, no paid calls.   npx tsx scripts/ad-fixes-test.ts
 * Set AD_FIXES_OUT=<folder> to keep the rendered ads.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { asksForAction, resolveCta, CTA_RULE } from "../lib/cta";
import { nextAdQuestion, type AdBrief } from "../lib/ad-brief";
import { ctaFor } from "../lib/ad-brief-v3";
import { buildBackgroundPrompt } from "../lib/ad-prompt-builder";
import { canvasFor } from "../lib/ad-imagegen";
import { drawSplitAdText, type Layers } from "../lib/text-overlay";
import { ARCHETYPE_CONFIGS, resolveArchetypeConfig } from "../lib/layout-archetypes";
import {
  detectProductBox, isCutOff, planLayout, placeInLowerArea, fitWithoutCrop,
  PlacementError, withPlacementRetries, type FracBox, type TextItem,
} from "../lib/placement";

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failed++;
};

const SIZES = ["1:1", "4:5", "9:16", "16:9", "1.91:1"];
const picture = (W: number, H: number, p: FracBox) =>
  sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b2a49"/><stop offset="1" stop-color="#3d5a8a"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <rect x="${p.x * W}" y="${p.y * H}" width="${p.w * W}" height="${p.h * H}" rx="20" fill="#e8c27a"/></svg>`
  )).jpeg({ quality: 92 }).toBuffer();

// Layers are percentages; does any of them touch the product?
const overlaps = (layers: Layers, p: FracBox) =>
  Object.values(layers).some((l) =>
    l!.x / 100 < p.x + p.w && (l!.x + l!.w) / 100 > p.x && l!.y / 100 < p.y + p.h && (l!.y + l!.h) / 100 > p.y);

(async () => {
  // ── button ──
  const brief: AdBrief = { v: 2, request: "ad for my candles", productSource: "text", color: "brand" };
  check("no action question is asked", nextAdQuestion(brief) === null);
  check("rule text is in the prompt constant", CTA_RULE.includes("Return cta: null unless"));
  check("plain request → no button", resolveCta("ad for my candle shop", "Shop Now") === null);
  check("studio palette sentences are not an action", !asksForAction("Use my brand colors from my profile. Place my logo at bottom-right of the image."));
  for (const r of ["buy now", "let people book a table", "sign up for our class", "visit us this week", "contact me for quotes"]) {
    check(`"${r}" → button kept`, resolveCta(r, "Go") === "Go");
  }
  check('model "null" → no button', resolveCta("buy it", "null") === null && resolveCta("buy it", null) === null);
  check("goal buttons only for buy / contact goals",
    !!ctaFor("sales", "other" as never) && !!ctaFor("enquiries", "food") && ctaFor("followers", "food") === null && ctaFor("launch", "food") === null);

  // ── prompt ──
  for (const size of SIZES) {
    const prompt = buildBackgroundPrompt({ bg: "#000000", accent: "#ffffff", textSide: "left", seed: "s", brandLocked: false, product: "a candle", aspectRatio: size });
    check(`${size} prompt frames the product low`, /lower 60%/.test(prompt) && /Top 35% is plain/.test(prompt) && prompt.includes(size === "1:1" ? "square frame" : size));
  }

  // ── detection ──
  const real = { x: 0.25, y: 0.45, w: 0.5, h: 0.45 };
  const found = await detectProductBox(await picture(1080, 1080, real));
  check("detected box covers the product, within 4%", !!found && found.x <= real.x && found.y <= real.y && found.x + found.w >= real.x + real.w && found.y + found.h >= real.y + real.h && (["x", "y", "w", "h"] as const).every((k) => Math.abs(found[k] - real[k]) < 0.04));
  check("whole product is not 'cut off'", !!found && !isCutOff(found));
  const cut = await detectProductBox(await picture(1080, 1080, { x: 0.3, y: 0.6, w: 0.4, h: 0.5 }));
  check("product running off the frame is cut off", !!cut && isCutOff(cut));
  check("plain background → no product", (await detectProductBox(await picture(1080, 1080, { x: 0, y: 0, w: 0, h: 0 }))) === null);

  // ── layout ──
  const item = (id: string, text: string, size: number, min: number): TextItem => ({ id, text, size, min, maxLines: 2, lineHeight: 1.2 });
  const measure = (_: string, t: string, s: number) => t.length * s * 0.5;
  const items = [item("headline", "Warm light at home", 90, 45), item("cta", "Shop now", 30, 26)];
  const box = { x: 200, y: 450, w: 680, h: 520 };
  const plan = planLayout({ w: 1080, h: 1080 }, box, items, measure);
  check("every element is above or below the product", !!plan && plan.every((e) => e.y + e.h <= box.y || e.y >= box.y + box.h));
  const tight = planLayout({ w: 1080, h: 1080 }, { ...box, y: 200, h: 820 }, items, measure);
  check("less space → smaller type", !!tight && !!plan && tight[0].size < plan[0].size);
  check("no space → null", planLayout({ w: 1080, h: 1080 }, { x: 0, y: 40, w: 1080, h: 1000 }, items, measure) === null);

  // ── real rendering, every size ──
  const out = process.env.AD_FIXES_OUT;
  if (out) mkdirSync(out, { recursive: true });
  const palette = { bg: "#1b2a49", accent: "#e8793b", text: "" };
  const logo = await sharp({ create: { width: 200, height: 80, channels: 4, background: "#ffffff" } }).png().toBuffer();
  const text = { textSide: "left" as const, headline: "Warm light for slow evenings", subhead: "Hand poured soy candles", cta: "Order now", palette, logo };
  const source = await picture(1080, 1080, real);
  for (const size of SIZES) {
    const { w, h } = canvasFor(size);
    const p = { x: 0.25, y: 0.43, w: 0.5, h: 0.49 };
    for (const id of Object.keys(ARCHETYPE_CONFIGS) as (keyof typeof ARCHETYPE_CONFIGS)[]) {
      let layers: Layers = {};
      const jpg = await drawSplitAdText(await picture(w, h, p), { ...text, productBox: p, archetype: resolveArchetypeConfig(id, size), onLayout: (l) => (layers = l) });
      check(`${size} ${id}: text, button and logo clear of the product`, !!layers.headline && !!layers.button && !overlaps(layers, p));
      if (out && id === "HERO_TYPE") writeFileSync(`${out}/${size.replace(":", "x")}.jpg`, jpg);
    }
    const resized = await fitWithoutCrop(source, real, w, h);
    check(`resize to ${size} keeps the whole product`, !isCutOff({ ...resized.box }, 0));
  }

  let layers: Layers = {};
  await drawSplitAdText(source, { ...text, cta: null, productBox: real, onLayout: (l) => (layers = l) });
  check("cta null → no button drawn", !!layers.headline && !layers.button);

  const framed = await placeInLowerArea(source, await picture(600, 400, real), 1080, 1920);
  check("uploaded photo sits in the lower 60%", framed.box.y >= 0.4 && framed.box.y + framed.box.h <= 0.95);

  const thrown = await drawSplitAdText(source, { ...text, productBox: { x: 0.02, y: 0.03, w: 0.96, h: 0.94 } }).catch((e) => e);
  check("no room → PlacementError with a clear message", thrown instanceof PlacementError && /without covering the product/.test(thrown.message));

  // ── retries ──
  const run = async (failures: number) => {
    let calls = 0;
    const result = await withPlacementRetries(async () => {
      if (++calls <= failures) throw new PlacementError();
      return "ok";
    }).catch((e) => e);
    return { calls, result };
  };
  const second = await run(2);
  check("succeeds on the second retry", second.result === "ok" && second.calls === 3);
  const never = await run(9);
  check("gives up after 2 retries", never.result instanceof PlacementError && never.calls === 3);

  console.log(failed ? `\n${failed} failed` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();
