import { isAdvisory } from "./poster-verify";
import { z } from "zod";
import { createStyledAd, offerToExtras, type CreateAdInput } from "./ad-create";
import { mockRender } from "./mock-render";
import { verifyPosterText } from "./poster-verify";
import { generateImages } from "./ideogram";
import { storeImage, loadImageBuffer, isAllowedImageUrl } from "./storage";
import { drawPosterExtras } from "./poster-extras";
import { captionFor, mockMode } from "./onboarding";
import type { Goal, Offer } from "./ad-brief-v3";
import { ctaForGoal, formatOffer, inferGoal } from "./first-ad-input";

// Server side of the first-ad screen: make an ad, re-draw its text for free.

const line = (n: number) => z.string().trim().max(n).optional();
export const OfferSchema = z.object({ price: line(20), oldPrice: line(20), discount: line(30), date: line(40) });

export const AdRequest = z.object({
  requestId: z.string().uuid(),
  facts: z.object({ name: z.string().trim().max(60), product: z.string().trim().min(2).max(120), customer: line(120), location: line(60) }),
  about: line(600), // the founder's own description, used only to infer the goal
  offer: OfferSchema.default({}),
  colors: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(4).default([]),
  avoidStyles: z.array(z.string().max(40)).max(8).default([]),
});
export type AdRequestBody = z.infer<typeof AdRequest>;

export const AdState = z.object({
  backgroundUrl: z.string().max(2000).refine(isAllowedImageUrl, "bad image"),
  presetId: z.string().max(40),
  zoneFrac: z.number().min(0.1).max(0.4),
  styleId: z.string().max(40),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  ctaLook: z.enum(["glow", "gradient", "flat", "flatLight"]).optional(),
});

export interface FirstAd {
  goal: Goal;
  url: string;
  state: z.infer<typeof AdState>;
  headline: string;
  subhead: string;
  caption: string;
  cta: string;
  warnings: string[];
  mock: boolean;
}

const DEFAULT_COLORS: [string, string] = ["#1F4E46", "#E8793B"];

export type CopyPreview = { headline: string; subhead: string; cta: string };

export async function makeFirstAd(body: AdRequestBody, userId: string, onCopy?: (c: CopyPreview) => void): Promise<FirstAd> {
  const mock = mockMode();
  const colors: [string, string] = body.colors.length >= 2 ? [body.colors[0], body.colors[1]] : DEFAULT_COLORS;
  const goal = inferGoal(body.facts.product, body.about);
  const button = ctaForGoal(goal, body.facts.product, body.facts.name);
  const offer = formatOffer(body.offer).offer;
  const input: CreateAdInput = {
    business: { name: body.facts.name || "Our business", product: body.facts.product, audience: body.facts.customer, location: body.facts.location },
    goal,
    offer,
    cta: button,
    reserveOffer: true,
    colors,
    seed: `${userId}:${body.requestId}`,
    avoidStyles: body.avoidStyles,
  };
  const ad = await createStyledAd(input, {
    onCopy: (c) => onCopy?.({ headline: c.headline, subhead: c.subhead, cta: button }),
    mockCopy: mock,
    render: mock
      ? mockRender
      : async ({ prompt, resolution }) => {
          const r = await generateImages({ prompt, count: 1, resolution });
          // never hand the founder a stock placeholder: a failed generation is an error
          if (r.fallback) throw new Error(`image generation failed: ${r.reason ?? "unknown"}`);
          return loadImageBuffer(r.urls[0]);
        },
    check: mock
      ? undefined
      : async (image, expected) => {
          const v = await verifyPosterText(image, expected);
          return { ok: v.ok, spellingOk: !v.checked || !!(v.headlineOk && v.subheadOk), issues: v.issues };
        },
  });
  const [url, backgroundUrl] = [await storeImage(ad.image, "jpg"), await storeImage(ad.base, "jpg")];
  const cta = ad.extras.cta ?? "";
  if (ad.warnings.length) console.warn("[ad-warnings]", ad.warnings);
  return {
    goal,
    url,
    state: { backgroundUrl, presetId: ad.presetId, zoneFrac: ad.zoneFrac, styleId: ad.styleId, accent: ad.accent, ctaLook: ad.ctaLook },
    headline: ad.headline,
    subhead: ad.subhead,
    caption: captionFor(ad.headline, ad.subhead, offer, cta),
    cta,
    // Layout and fitting notes are logged above, never shown.
    warnings: ad.warnings.filter((w) => !isAdvisory(w) && !/reserved area|does not fit|stacked|headline margins|inside the .* margin|misspelled:/i.test(w)),
    mock,
  };
}

// "Edit text": only the code-drawn layer (offer + button). No image model, no cost.
export async function editAdText(state: z.infer<typeof AdState>, offer: Offer, cta: string): Promise<{ url: string; overflow: boolean }> {
  const base = await loadImageBuffer(state.backgroundUrl);
  const r = await drawPosterExtras(base, {
    extras: offerToExtras(offer, cta),
    presetId: state.presetId,
    zoneFrac: state.zoneFrac,
    accent: state.accent,
    ctaLook: state.ctaLook,
  });
  return { url: await storeImage(r.buffer, "jpg"), overflow: r.warnings.some((w) => /does not fit/i.test(w)) };
}

// Double click / refresh protection: one result per (user, requestId).
// In-memory, so it holds per server instance only — a durable version needs a table.
const inFlight = new Map<string, { at: number; result: Promise<FirstAd> }>();
const TTL = 15 * 60_000;

export function once(key: string, make: () => Promise<FirstAd>): Promise<FirstAd> {
  const now = Date.now();
  inFlight.forEach((v, k) => { if (now - v.at > TTL) inFlight.delete(k); });
  const hit = inFlight.get(key);
  if (hit) return hit.result;
  const result = make();
  inFlight.set(key, { at: now, result });
  result.catch(() => inFlight.delete(key)); // a failure may be retried
  return result;
}
