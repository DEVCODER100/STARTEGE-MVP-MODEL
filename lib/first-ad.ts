import { isAdvisory } from "./poster-verify";
import { z } from "zod";
import { createStyledAd, offerToExtras, type CreateAdInput } from "./ad-create";
import { mockRender } from "./mock-render";
import { verifyPosterText } from "./poster-verify";
import { generateImages } from "./ideogram";
import { storeImage, loadImageBuffer, isAllowedImageUrl } from "./storage";
import { drawPosterExtras } from "./poster-extras";
import { captionFor, mockMode } from "./onboarding";
import type { Offer } from "./ad-brief-v3";

// Server side of the first-ad screen: make an ad, re-draw its text for free.

const line = (n: number) => z.string().trim().max(n).optional();
export const OfferSchema = z.object({ price: line(20), oldPrice: line(20), discount: line(30), date: line(40) });

export const AdRequest = z.object({
  requestId: z.string().uuid(),
  facts: z.object({ name: z.string().trim().max(60), product: z.string().trim().min(2).max(120), customer: line(120), location: line(60) }),
  goal: z.enum(["sales", "launch", "enquiries", "followers"]),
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

export async function makeFirstAd(body: AdRequestBody, userId: string): Promise<FirstAd> {
  const mock = mockMode();
  const colors: [string, string] = body.colors.length >= 2 ? [body.colors[0], body.colors[1]] : DEFAULT_COLORS;
  const input: CreateAdInput = {
    business: { name: body.facts.name || "Our business", product: body.facts.product, audience: body.facts.customer, location: body.facts.location },
    goal: body.goal,
    offer: body.offer,
    colors,
    seed: `${userId}:${body.requestId}`,
    avoidStyles: body.avoidStyles,
  };
  const ad = await createStyledAd(input, {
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
    url,
    state: { backgroundUrl, presetId: ad.presetId, zoneFrac: ad.zoneFrac, styleId: ad.styleId, accent: ad.accent, ctaLook: ad.ctaLook },
    headline: ad.headline,
    subhead: ad.subhead,
    caption: captionFor(ad.headline, ad.subhead, body.offer, cta),
    cta,
    // Layout and fitting notes are logged above, never shown.
    warnings: ad.warnings.filter((w) => !isAdvisory(w) && !/reserved area|does not fit|stacked|headline margins|inside the .* margin|misspelled:/i.test(w)),
    mock,
  };
}

// "Edit text": only the code-drawn layer (offer + button). No image model, no cost.
export async function editAdText(state: z.infer<typeof AdState>, offer: Offer, cta: string): Promise<string> {
  const base = await loadImageBuffer(state.backgroundUrl);
  const r = await drawPosterExtras(base, {
    extras: offerToExtras(offer, cta),
    presetId: state.presetId,
    zoneFrac: state.zoneFrac,
    accent: state.accent,
    ctaLook: state.ctaLook,
  });
  return storeImage(r.buffer, "jpg");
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
