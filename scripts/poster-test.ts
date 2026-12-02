/**
 * Poster-mode test with the Razer benchmark inputs (extra-text-layer design).
 *
 *   npx tsx scripts/poster-test.ts           → AFTER: new prompt + code layer  (2 Ideogram calls ≈ $0.06)
 *   npx tsx scripts/poster-test.ts before    → BEFORE: original 803dfd7 prompt, Ideogram draws everything (2 calls)
 *
 * Output: outputs/poster-after/  (or outputs/poster-before/)
 * After the Ideogram calls it also (no extra Ideogram cost):
 *   • re-draws the keyboard base with all 5 presets (fonts / CTA looks) → preset-*.jpg
 *   • demos a FREE text edit on the headset (new price, discount, CTA)   → headset-edited.jpg
 */
import fs from "fs";
import path from "path";
import { config } from "dotenv";
config({ path: path.join(process.cwd(), ".env.local"), quiet: true } as never);

import { createCanvas } from "@napi-rs/canvas";
import { buildPosterPrompt, buildNativePosterPrompt } from "../lib/poster-prompt";
import { generateImages, V4_RESOLUTION } from "../lib/ideogram";
import { pickLever } from "../lib/ad-prompt-builder";
import { drawPosterExtras, requiredZoneFrac, type PosterExtras } from "../lib/poster-extras";
import { getPosterPreset, POSTER_PRESET_IDS } from "../lib/poster-presets";

const MODE = process.argv[2] === "before" ? "before" : "after";
const OUT = path.join(process.cwd(), "outputs", MODE === "before" ? "poster-before" : "poster-after");
fs.mkdirSync(OUT, { recursive: true });

// A stand-in for the user's REAL uploaded logo: transparent PNG, white tracked wordmark.
function fakeLogo(): Buffer {
  const c = createCanvas(520, 110);
  const x = c.getContext("2d");
  x.fillStyle = "#FFFFFF";
  x.font = "600 64px Arial";
  x.textBaseline = "middle";
  x.letterSpacing = "22px";
  x.fillText("RAZER", 6, 56);
  return c.toBuffer("image/png");
}

const cases = [
  {
    name: "keyboard",
    presetId: "poster_diagonal",
    product: "gaming keyboards, headsets and tech gear",
    description: "a black RGB mechanical gaming keyboard",
    copy: { headline: "UNLEASH YOUR EDGE", subhead: "Next-gen gaming gear. Built to dominate.", cta: "Shop Now", bullets: ["Cutting-edge technology", "Excellent engineering", "Sustainable"] },
    colors: ["#1E6B12", "#3DD62A"] as [string, string],
    extras: { cta: "Shop Now", bullets: ["Cutting-edge technology", "Excellent engineering", "Sustainable"] } as PosterExtras,
  },
  {
    name: "headset",
    presetId: "centered_spotlight",
    product: "gaming keyboards, headsets and tech gear",
    description: "a black over-ear gaming headset with a green logo on the ear cup",
    copy: { headline: "ENGINEERED FOR VICTORY", subhead: "Pro-grade gear. Sustainably built. Ready to dominate.", cta: "Explore Razer", bullets: ["Cutting-edge technology", "Excellent engineering", "Sustainable"] },
    colors: ["#0B3A12", "#4CC72B"] as [string, string],
    // full offer stack: stresses the text budget + fit logic
    extras: {
      cta: "Explore Razer",
      bullets: ["Cutting-edge technology", "Excellent engineering", "Sustainable"],
      price: "$129.99", oldPrice: "$179.99", discount: "-28%",
      urgency: "Ends Sunday", finePrint: "T&Cs apply. While stocks last.",
    } as PosterExtras,
  },
];

(async () => {
  const log: string[] = [];
  const bases: Record<string, Buffer> = {};
  for (const c of cases) {
    const lever = pickLever(`razer-${c.name}`);
    const preset = getPosterPreset(c.presetId);
    let prompt: string;
    let zoneFrac = 0.2;
    if (MODE === "before") {
      prompt = buildNativePosterPrompt({ product: c.product, description: c.description, copy: c.copy, colors: c.colors, lever, brandName: "Razer" });
    } else {
      zoneFrac = requiredZoneFrac(c.extras, preset, true);
      prompt = buildPosterPrompt({ product: c.product, description: c.description, copy: c.copy, colors: c.colors, lever, headlineFontPhrase: preset.headlineFontPhrase, emptyZoneFrac: zoneFrac });
    }
    log.push(`=== ${c.name} (preset ${c.presetId}, zone ${zoneFrac})\n${prompt}\n`);
    const r = await generateImages({ prompt, count: 1, aspectRatio: "ASPECT_4_5", resolution: V4_RESOLUTION.ASPECT_4_5 });
    console.log(c.name, r.fallback ? `FALLBACK: ${r.reason}` : "ok");
    if (r.fallback) continue;
    const buf = Buffer.from(await (await fetch(r.urls[0])).arrayBuffer());
    if (MODE === "before") {
      fs.writeFileSync(path.join(OUT, `razer-${c.name}.png`), buf);
      continue;
    }
    bases[c.name] = buf;
    fs.writeFileSync(path.join(OUT, `${c.name}-base.png`), buf); // Ideogram image, no code layer
    const res = await drawPosterExtras(buf, { extras: c.extras, presetId: c.presetId, zoneFrac, logo: fakeLogo() });
    fs.writeFileSync(path.join(OUT, `${c.name}-final.jpg`), res.buffer);
    log.push(`${c.name}: accent ${res.accent}, text ${res.textColor}, warnings: ${JSON.stringify(res.warnings)}\n`);
  }
  fs.writeFileSync(path.join(OUT, "prompts.txt"), log.join("\n"));
  if (MODE === "before" || !bases.keyboard) return;

  // Same Ideogram base, all 5 presets → proves fonts / CTA looks are code-side and free.
  for (const id of POSTER_PRESET_IDS) {
    const res = await drawPosterExtras(bases.keyboard, { extras: cases[0].extras, presetId: id, zoneFrac: 0.2, logo: fakeLogo() });
    fs.writeFileSync(path.join(OUT, `preset-${id}.jpg`), res.buffer);
  }
  // FREE text edit: new price / discount / CTA over the stored base. No Ideogram call.
  if (bases.headset) {
    const c = cases[1];
    const edited: PosterExtras = { ...c.extras, price: "$119.99", discount: "-33%", cta: "Buy Now", urgency: "Today only" };
    const res = await drawPosterExtras(bases.headset, { extras: edited, presetId: c.presetId, zoneFrac: requiredZoneFrac(c.extras, getPosterPreset(c.presetId), true), logo: fakeLogo() });
    fs.writeFileSync(path.join(OUT, "headset-edited.jpg"), res.buffer);
  }
  console.log("done →", OUT);
})();
