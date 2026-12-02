import { SAFE_ZONE_RULE } from "./prompt-constants";
import type { AdCopy, AdLever } from "./ad-brief";

// ─────────────────────────────────────────────────────────────────────────────
// POSTER MODE — Ideogram draws ONLY the headline, the subheadline and the hero.
// Everything factual (price, old price, discount badge, checklist, urgency, CTA,
// fine print, logo) is drawn by code afterwards (lib/poster-extras.ts), inside a
// calm empty zone this prompt reserves at the bottom of the canvas.
//
// Sits BESIDE the Sharp text-overlay engine (lib/text-overlay.ts), which stays the
// default path and the fallback. Enabled only when env POSTER_MODE=1 AND the
// request asks for it (poster:true).
// ─────────────────────────────────────────────────────────────────────────────

export const POSTER_DEFAULT_ASPECT = "4:5";

export function posterEnabled(): boolean {
  return process.env.POSTER_MODE === "1";
}

// The prompt Ideogram gets in poster mode.
export function buildPosterPrompt(opts: {
  product: string;
  description?: string;
  copy: Pick<AdCopy, "headline" | "subhead">;
  colors: [string, string];
  lever: AdLever;
  headlineFontPhrase?: string; // from the preset; falls back to the lever font
  emptyZoneFrac?: number; // bottom share kept empty for the code layer (default 0.2)
  forRemix?: boolean;
  retryNote?: string; // appended on a vision-check retry ("spell X exactly", "keep inside the margin")
}): string {
  const { product, description, copy, colors, lever, forRemix } = opts;
  const [colorA, colorB] = colors;
  const zonePct = Math.round((opts.emptyZoneFrac ?? 0.2) * 100);
  const font = opts.headlineFontPhrase || lever.font;

  const subject = forRemix
    ? `Keep the provided product object exactly as it is, shown large and photorealistic in the middle-lower part of the poster, fully above the empty bottom zone.`
    : `${description || product} shown large and photorealistic in the middle-lower part of the poster, ${lever.render}, fully above the empty bottom zone.`;

  return `A bold, premium, full-canvas vertical social-media advertisement poster for ${product}.
Massive bold ${font} headline at the top reading "${copy.headline}" (may break into two lines). Keep the headline fully inside a 6% margin from every edge of the canvas — no letter may touch or cross that margin.
Directly below it, a subheadline reading "${copy.subhead}", set large and clearly legible on a phone — about 3% of the poster height, roughly 30% larger than ordinary subheadline text — with normal tight letter spacing (no wide tracking, no spaced-out letters), also inside the 6% margin.
${subject}
Keep the bottom ${zonePct}% of the canvas a calm, empty, plain-background zone: NO text, NO buttons, NO icons, NO objects, NO logos, NO shapes there — only the smooth background continuing underneath the product.
Render NO other text anywhere: no bullet lists, no checklists, no buttons, no prices, no badges, no logos, no wordmarks, no small print.
${lever.bg} background in ${colorA} and ${colorB}, with a subtle bold diagonal light streak. High-contrast, premium, magazine-grade, crisp typography, social-media ready, ready to post.${opts.retryNote ? ` ${opts.retryNote}` : ""}`;
}

// The ORIGINAL 803dfd7 prompt (Ideogram draws everything, incl. checklist, CTA and
// brand wordmark). Kept verbatim for before/after comparison and as a fallback.
export function buildNativePosterPrompt(opts: {
  product: string;
  description?: string;
  copy: AdCopy;
  colors: [string, string];
  lever: AdLever;
  brandName?: string;
  forRemix?: boolean;
}): string {
  const { product, description, copy, colors, lever, brandName, forRemix } = opts;
  const [colorA, colorB] = colors;

  const subject = forRemix
    ? `Keep the provided product object exactly as it is, shown large and photorealistic in the lower portion of the poster.`
    : `${description || product} shown large and photorealistic in the lower portion of the poster, ${lever.render}.`;

  const bullets = (copy.bullets ?? []).filter(Boolean).slice(0, 3);
  const checklist = bullets.length
    ? `A vertical checklist of ${bullets.length} short items, each preceded by a small filled circular check badge in ${colorB}, reading:\n${bullets
        .map((b) => `"✓ ${b}"`)
        .join("\n")}\n`
    : "";

  const cta = copy.cta?.trim();
  const ctaLine = cta ? `A solid rounded pill CTA button near the bottom reading "${cta}".\n` : "";
  const logoLine = brandName ? `A small "${brandName}" brand wordmark logo in a bottom corner.\n` : "";

  return `A bold, premium, full-canvas vertical social-media advertisement poster for ${product}.
Massive bold ${lever.font} headline at the top reading "${copy.headline}" (may break into two lines).
Smaller subheadline directly below reading "${copy.subhead}".
${checklist}${subject}
${ctaLine}${logoLine}${lever.bg} background in ${colorA} and ${colorB}, with a subtle bold diagonal light streak. High-contrast, premium, magazine-grade, crisp typography, social-media ready, ready to post. ${SAFE_ZONE_RULE}`;
}
