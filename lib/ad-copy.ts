import { chat } from "./claude";
import type { AdCopy, ColorCombo } from "./ad-brief";
import { COLOR_COMBO_IDS } from "./ad-brief";
import { HEADLINE_FULL, HEADLINE_SPLIT } from "./prompt-constants";
import {
  isStrategeBrand,
  isBannedHeadline,
  isBannedCta,
  STRATEGE_HEADLINE_GUIDE,
  STRATEGE_SUBHEAD_GUIDE,
  STRATEGE_CTA_GUIDE,
  strategeHeadlineFallback,
  strategeSubheadFallback,
  strategeCtaFallback,
} from "./brand-locks";
import { CTA_RULE, resolveCta } from "./cta";

function smallHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const cleanStr = (v: unknown, max: number) =>
  String(v ?? "").trim().replace(/^["']|["']$/g, "").slice(0, max);

// AI copywriting for the Ad Studio flow:
//  - describeProduct(): Claude vision summarises the uploaded photo (so the
//    prompt builder / lookalike generation knows the real product).
//  - writeAdCopy(): writes the headline / subheadline / CTA that Ideogram
//    renders natively, and suggests a color combo.

const DESCRIBE_SYSTEM = `You describe ONLY the physical product in the image for an ad designer.
Rules:
- 30 words max, one sentence, no preamble.
- Mention the object, material, color, finish, and shape.
- IGNORE any background, surface, text, logo, or watermark.
- Do not invent a brand name. Output the description text only.`;

const SCREENSHOT_DESC_SYSTEM = `This is a screenshot of a SaaS / software product.
Describe in 30 words MAX, one short paragraph, no preamble:
- the product category (analytics, productivity, design tool, dashboard, etc),
- what the main UI element shows,
- the visual style (minimal, dense, colorful, dark, etc).
Output the description text only.`;

// Vision summary of an uploaded app/website screenshot — feeds the headline
// generator so copy matches the actual product shown.
export async function describeScreenshot(screenshotDataUri: string): Promise<string> {
  try {
    const r = await chat({
      model: "sonnet",
      system: SCREENSHOT_DESC_SYSTEM,
      temperature: 0.2,
      maxTokens: 120,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this product screenshot." },
            { type: "image_url", image_url: { url: screenshotDataUri } },
          ],
        },
      ],
    });
    return r.text.trim().replace(/^["']|["']$/g, "").slice(0, 240);
  } catch {
    return "";
  }
}

const STYLE_REF_SYSTEM = `This image is a STYLE REFERENCE for an ad (it will never appear in the output).
Describe in 25 words MAX, one line, no preamble: the dominant colors (as hex approximations), the lighting style, and the overall mood. Output the description only.`;

// Vision hints from a reference_style upload — palette/mood ONLY; the image
// itself is never composited into the output.
export async function describeStyleReference(dataUri: string): Promise<string> {
  try {
    const r = await chat({
      model: "sonnet",
      system: STYLE_REF_SYSTEM,
      temperature: 0.2,
      maxTokens: 100,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this style reference." },
            { type: "image_url", image_url: { url: dataUri } },
          ],
        },
      ],
    });
    return r.text.trim().slice(0, 200);
  } catch {
    return "";
  }
}

export async function describeProduct(
  photoDataUri: string
): Promise<string> {
  try {
    const r = await chat({
      // Vision: use Sonnet for reliable image understanding.
      model: "sonnet",
      system: DESCRIBE_SYSTEM,
      temperature: 0.2,
      maxTokens: 120,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe the product in this image." },
            { type: "image_url", image_url: { url: photoDataUri } },
          ],
        },
      ],
    });
    return r.text.trim().replace(/^["']|["']$/g, "").slice(0, 240);
  } catch {
    return "";
  }
}

const COPY_SYSTEM = `You write the on-image text for a clean, modern social-media product ad.

Return STRICT JSON only:
{"headline": "...", "subhead": "...", "cta": null, "color": "..."}

Rules:
- headline: ${HEADLINE_FULL}, punchy, scroll-stopping. Title case or UPPERCASE feel. No period.
- subhead: 3 to 8 words, supports the headline.
- cta: null, or 1 to 3 words of button text.
- ${CTA_RULE}
- color: pick ONE of: ${COLOR_COMBO_IDS.join(", ")} — choose what best fits the product/brand mood.
- Plain, confident English. No emojis. No hashtags. No quotes inside values.`;

// ─── Stratège self-marketing copy (Lock 3 + Lock 4) ─────────────────────────
const STRATEGE_COPY_SYSTEM = `You write the on-image text for a Stratège self-marketing ad.

Return STRICT JSON only:
{"headline": "...", "subhead": "...", "cta": null}

${CTA_RULE}

${STRATEGE_HEADLINE_GUIDE}

${STRATEGE_SUBHEAD_GUIDE}

${STRATEGE_CTA_GUIDE}

Lengths & form:
- headline: 2 to 7 words. Founder voice — a question, a truth, or a specific moment. Not ALL CAPS marketing.
- subhead: 4 to 10 words, a concrete moment, not a claim.
- No emojis, no hashtags, no quotes inside values.`;

// Short, on-brand fallbacks for split-half layouts (2-3 words, ≤10 chars/word).
const SHORT_STRATEGE_HEADLINES = [
  "Ship it.",
  "Post today.",
  "Built today.",
  "Made today.",
  "Open the desk.",
  "Your stories.",
  "The desk's open.",
];

function isSplitHeadline(h: string): boolean {
  const words = (h || "").replace(/[.!?,;:]/g, "").trim().split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= 3 && words.every((w) => w.length <= 10);
}

// Generates Stratège copy and validates it against the banned patterns,
// regenerating up to 3 times. `split` adds the 2-3 word split-half cap (used
// when a screenshot fills the other half). Curated fallbacks if it never passes.
async function writeStrategeCopy(args: {
  product: string;
  brand: Record<string, unknown>;
  split?: boolean;
  request: string;
}): Promise<AdCopy & { suggestedColor?: ColorCombo }> {
  const seed = String(args.brand.brand_name ?? args.product ?? "stratege");
  const h = smallHash(seed);
  const split = !!args.split;
  const splitNote = split
    ? ` This ad uses a SPLIT-HALF layout (a screenshot fills the other half), so the headline MUST be ${HEADLINE_SPLIT} — keep the founder voice but very short (e.g. "Ship it.", "Open the desk.", "Built today.").`
    : "";

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await chat({
        model: "haiku",
        system: STRATEGE_COPY_SYSTEM,
        temperature: 0.9 + attempt * 0.05,
        maxTokens: 200,
        messages: [
          {
            role: "user",
            content: `Write a fresh Stratège ad: headline, subhead, CTA.${args.request ? `\nUser's request: ${args.request}` : ""}${splitNote}${
              attempt
                ? " Your previous attempt sounded too generic/corporate or was too long — pick a more specific, shorter founder moment."
                : ""
            }\n\nReturn the JSON.`,
          },
        ],
      });
      const s = r.text.indexOf("{");
      const e = r.text.lastIndexOf("}");
      if (s === -1 || e === -1) continue;
      const obj = JSON.parse(r.text.slice(s, e + 1));
      const headline = cleanStr(obj.headline, 60);
      const subhead = cleanStr(obj.subhead, 90);
      let cta = resolveCta(args.request, obj.cta);

      if (isBannedHeadline(headline)) continue; // regenerate
      if (split && !isSplitHeadline(headline)) continue; // too long for the split half
      if (cta && isBannedCta(cta)) cta = strategeCtaFallback(h + attempt);
      return {
        headline,
        subhead: subhead || strategeSubheadFallback(h),
        cta,
      };
    } catch {
      continue;
    }
  }

  // Never passed — use curated, always-on-brand copy.
  return {
    headline: split ? SHORT_STRATEGE_HEADLINES[h % SHORT_STRATEGE_HEADLINES.length] : strategeHeadlineFallback(h),
    subhead: strategeSubheadFallback(h),
    cta: resolveCta(args.request, strategeCtaFallback(h)),
  };
}

// ─── SaaS / screenshot copy (Problem 2) ─────────────────────────────────────
const SCREENSHOT_COPY_SYSTEM = `You write the on-image text for an ad for a SaaS / software product (NOT a physical product).

Return STRICT JSON only:
{"headline": "...", "subhead": "...", "cta": null}

${CTA_RULE}

Headlines must:
- Speak to user OUTCOMES, not features.
- NEVER use generic AI-tool language: no "AI-powered", "intelligent", "cutting-edge", "revolutionary", "next-gen", "smart", "supercharge".
- Use specific, founder-relevant language: "Ship faster", "Stop [pain point]", "Built for [specific user]".
- Match the product's apparent category (productivity, design, analytics, etc) — infer it from the product description provided.

These ads use a SPLIT-HALF layout: the headline sits in only HALF the canvas width (the other half holds a product screenshot). So the headline MUST be ${HEADLINE_SPLIT}. Short and punchy.
Good examples: "Ship faster." / "Built for founders." / "The desk is open." / "Post in minutes."
Bad examples (too long): "Turn your business moments into finished marketing" / "Strategy made simple for modern founders"

Lengths: headline ${HEADLINE_SPLIT}; subhead 4-9 words; cta null or 1-3 words. No emojis, no hashtags, no quotes inside values.`;

const BANNED_SAAS_WORDS = [
  "ai-powered", "ai powered", "intelligent", "cutting-edge", "cutting edge",
  "revolutionary", "next-gen", "next gen", "supercharge", "smart",
];

function hasBannedSaasWord(s: string): boolean {
  const t = (s || "").toLowerCase();
  return BANNED_SAAS_WORDS.some((w) => t.includes(w));
}

async function writeScreenshotCopy(args: {
  product: string;
  description?: string;
  brand: Record<string, unknown>;
  request: string;
}): Promise<AdCopy & { suggestedColor?: ColorCombo }> {
  const { product, description, brand, request } = args;
  const ctx = [
    brand.brand_name && `Brand: ${brand.brand_name}`,
    brand.target_audience && `Audience: ${brand.target_audience}`,
    brand.usp && `USP: ${brand.usp}`,
  ]
    .filter(Boolean)
    .join("\n");

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await chat({
        model: "haiku",
        system: SCREENSHOT_COPY_SYSTEM,
        temperature: 0.8 + attempt * 0.1,
        maxTokens: 200,
        messages: [
          {
            role: "user",
            content: `User's request: ${request || "(none)"}
Product: ${product}
${description ? `What the screenshot shows: ${description}\n` : ""}${ctx ? ctx + "\n" : ""}${
              attempt ? "Your previous attempt used banned AI-tool language — avoid it.\n" : ""
            }
Return the JSON.`,
          },
        ],
      });
      const s = r.text.indexOf("{");
      const e = r.text.lastIndexOf("}");
      if (s === -1 || e === -1) continue;
      const obj = JSON.parse(r.text.slice(s, e + 1));
      const headline = cleanStr(obj.headline, 60);
      const subhead = cleanStr(obj.subhead, 90);
      const cta = resolveCta(request, obj.cta);
      if (!headline) continue;
      if (hasBannedSaasWord(headline) || hasBannedSaasWord(subhead)) continue; // regen
      return { headline, subhead, cta };
    } catch {
      continue;
    }
  }
  return { headline: "Built for builders", subhead: `Meet ${product}`.slice(0, 90), cta: null };
}

// ─── Rich-poster bullets (3 short feature points) ───────────────────────────
const BULLETS_SYSTEM = `You write exactly 3 short feature/benefit bullet points for a product ad poster.

Return STRICT JSON only: {"bullets": ["...", "...", "..."]}

Each bullet: 1 to 3 words, a concrete product strength (e.g. "Cutting-edge technology", "All-day battery", "Sustainably built", "Tournament-grade"). Title case, no emojis, no punctuation, no quotes inside values. Make them specific to the product.`;

export async function writeBullets(args: {
  product: string;
  description?: string;
  brand: Record<string, unknown>;
}): Promise<string[]> {
  try {
    const r = await chat({
      model: "haiku",
      system: BULLETS_SYSTEM,
      temperature: 0.7,
      maxTokens: 120,
      messages: [
        {
          role: "user",
          content: `Product: ${args.product}${
            args.description ? `\nDetails: ${args.description}` : ""
          }${args.brand.brand_name ? `\nBrand: ${args.brand.brand_name}` : ""}\n\nReturn the JSON.`,
        },
      ],
    });
    const s = r.text.indexOf("{");
    const e = r.text.lastIndexOf("}");
    if (s === -1 || e === -1) return [];
    const obj = JSON.parse(r.text.slice(s, e + 1));
    if (!Array.isArray(obj.bullets)) return [];
    return obj.bullets.map((b: unknown) => cleanStr(b, 28)).filter(Boolean).slice(0, 3);
  } catch {
    return [];
  }
}

export async function writeAdCopy(args: {
  product: string;
  description?: string;
  brand: Record<string, unknown>;
  screenshot?: boolean;
  request?: string; // the user's own words: only these can justify a button
}): Promise<AdCopy & { suggestedColor?: ColorCombo }> {
  const { product, description, brand, screenshot, request = "" } = args;

  // Stratège marketing itself → locked voice + validation. On a screenshot
  // (split-half) layout, also enforce the 2-3 word cap.
  if (isStrategeBrand(brand)) return writeStrategeCopy({ product, brand, split: !!screenshot, request });

  // SaaS screenshot ad → outcome-driven voice, no AI-tool clichés.
  if (screenshot) return writeScreenshotCopy({ product, description, brand, request });
  const ctx = [
    brand.brand_name && `Brand: ${brand.brand_name}`,
    brand.product && `Product line: ${brand.product}`,
    brand.target_audience && `Audience: ${brand.target_audience}`,
    brand.usp && `USP: ${brand.usp}`,
    brand.content_style && `Tone: ${brand.content_style}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const r = await chat({
      model: "haiku",
      system: COPY_SYSTEM,
      temperature: 0.85,
      maxTokens: 200,
      messages: [
        {
          role: "user",
          content: `User's request: ${request || "(none)"}
Product: ${product}
${description ? `Product details: ${description}\n` : ""}Startup:
${ctx || "(not set)"}

Return the JSON.`,
        },
      ],
    });
    const s = r.text.indexOf("{");
    const e = r.text.lastIndexOf("}");
    if (s === -1 || e === -1) throw new Error("no json");
    const obj = JSON.parse(r.text.slice(s, e + 1));
    const clean = (v: unknown, max: number) =>
      String(v ?? "").trim().replace(/^["']|["']$/g, "").slice(0, max);
    const headline = clean(obj.headline, 60);
    if (!headline) throw new Error("no headline");
    const suggested = COLOR_COMBO_IDS.includes(obj.color)
      ? (obj.color as ColorCombo)
      : undefined;
    return {
      headline,
      subhead: clean(obj.subhead, 90),
      cta: resolveCta(request, obj.cta),
      suggestedColor: suggested,
    };
  } catch {
    return fallbackCopy(product);
  }
}

function fallbackCopy(product: string): AdCopy {
  const name = product.trim() || "Our Product";
  return {
    headline: "New Arrival",
    subhead: `Meet the ${name}`.slice(0, 90),
    cta: null,
  };
}

// Patch existing copy from a natural-language edit instruction
// ("change the headline to X", "make it say 40% off", "shorter CTA").
const EDIT_SYSTEM = `You edit the text fields of a product ad based on a user instruction.

You are given the current JSON and an instruction. Return the FULL updated JSON only:
{"headline": "...", "subhead": "...", "cta": "..."}

Rules:
- Change ONLY what the instruction asks; keep the other fields as they were.
- Keep lengths tight: headline 2-5 words, subhead 3-8 words, cta 1-3 words, or null for no button.
- Never invent offers, availability or product claims.
- No quotes inside values, no emojis, no hashtags.`;

export async function editAdCopy(
  current: AdCopy,
  instruction: string
): Promise<AdCopy> {
  try {
    const r = await chat({
      model: "haiku",
      system: EDIT_SYSTEM,
      temperature: 0.4,
      maxTokens: 200,
      messages: [
        {
          role: "user",
          content: `Current: ${JSON.stringify(current)}
Instruction: ${instruction}

Return the updated JSON.`,
        },
      ],
    });
    const s = r.text.indexOf("{");
    const e = r.text.lastIndexOf("}");
    if (s === -1 || e === -1) throw new Error("no json");
    const obj = JSON.parse(r.text.slice(s, e + 1));
    const clean = (v: unknown, max: number, fb: string): string => {
      const out = String(v ?? "").trim().replace(/^["']|["']$/g, "").slice(0, max);
      return out || fb;
    };
    return {
      headline: clean(obj.headline, 60, current.headline),
      subhead: clean(obj.subhead, 90, current.subhead),
      cta: obj.cta === null ? null : clean(obj.cta, 24, current.cta ?? "") || null,
    };
  } catch {
    return current;
  }
}
