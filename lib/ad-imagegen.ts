import sharp from "sharp";
import { generateImages, remixImage, V4_RESOLUTION, type IdeogramAspect } from "./ideogram";
import { loadImageBuffer, storeImage } from "./storage";
import {
  buildBackgroundPrompt,
  pickLever,
  resolveCombo,
} from "./ad-prompt-builder";
import { parseDescription } from "./ad-brief-parser";
import { mergeWithDefaults } from "./ad-brief-merger";
import { writeAdCopy, writeBullets, describeScreenshot } from "./ad-copy";
import { buildPosterPrompt, posterEnabled, POSTER_DEFAULT_ASPECT } from "./poster-prompt";
import { getPosterPreset, POSTER_PRESET_IDS } from "./poster-presets";
import { advisoryNote, verifyPosterText, type PosterVerification } from "./poster-verify";
import { createStyledAd } from "./ad-create";
import { goalFrom } from "./ad-brief-v3";
import { drawPosterExtras, requiredZoneFrac, type PosterExtras, type PosterRenderState } from "./poster-extras";
import { isStrategeBrand } from "./brand-locks";
import { pickStrategePalette, fnv1a } from "./prompt-constants";
import { compositeScreenshotInFrame, type FrameType } from "./device-frames";
import { drawSplitAdText } from "./text-overlay";
import type { Layers } from "./text-overlay";
import { resolveArchetypeConfig, pickArchetype, isCopyHeavy, type Corner } from "./layout-archetypes";
import { logPromptConsole, logPromptFile } from "./prompt-log";
import type { AdBrief, AdCopy, AdLever, AdMode, ColorCombo } from "./ad-brief";
import { isMood, type Archetype, type Mood } from "./resolved-brief";
import {
  detectProductBox,
  isCutOff,
  placeInLowerArea,
  fitWithoutCrop,
  PlacementError,
  PLACEMENT_RETRIES,
  withPlacementRetries,
  type FracBox,
} from "./placement";

// Ad generation pipeline. Ideogram renders ONLY a text-free background (a hero
// scene / the product / a flat brand field); ALL ad text is drawn afterward by
// Sharp (lib/text-overlay.ts), so spelling is always correct and text always
// lands inside the safe zone. One text engine for every brand.
//   exact     → Ideogram v4 remix (keeps the real uploaded product), text-free
//   lookalike → Ideogram v4 generate the product, text-free
//   text      → Ideogram v4 generate from the typed product name, text-free

const REMIX_IMAGE_WEIGHT = 68; // 60-75: keep product recognisable, allow new bg+text

// Debug payload so we can see the exact prompt + decisions behind any image.
export interface AdDebug {
  prompt: string;
  parsedFields?: unknown;
  mergedFields?: unknown;
  levers: Record<string, unknown>;
}

export interface GeneratedAd {
  url: string;
  copy: AdCopy;
  mode: AdMode | "text";
  color: ColorCombo;
  lever: AdLever;
  archetype: Archetype;
  fallback: boolean;
  debug: AdDebug;
  state?: AdRenderState; // everything needed to re-edit this ad (Part C)
  posterState?: PosterRenderState; // poster mode: stored Ideogram image + extras (free re-render)
}

// Everything needed to RE-RENDER an ad without re-asking anything (Part C —
// conversational editing). Persisted per generation (chat_messages.image_meta).
//  • a text-side edit (copy / archetype / logo slot) re-runs Sharp over
//    `backgroundUrl` with NO Ideogram call and NO credit (same background pixels);
//  • a background-side edit (mood / product) regenerates the Ideogram bg (1 credit).
export interface AdRenderState {
  v: 3;
  backgroundUrl: string; // the pre-text background (Ideogram bg + composited product photo)
  brandLocked: boolean;
  palette: { bg: string; accent: string; text: string };
  textSide: "left" | "right";
  side: AdLever["side"];
  seed: string;
  render?: string;
  archetype: Archetype;
  aspectRatio?: string;
  mood?: string;
  copy: AdCopy;
  price?: string;
  discount?: string;
  logoUrl?: string;
  logoCorner?: Corner; // "move logo" edits override the archetype's default slot
  headlineScale?: number;
  layers?: Layers; // where the text layers landed on the final image
  productPhotoUrl?: string; // uploaded hero (already baked into backgroundUrl)
  productName?: string; // named hero (for a background regen)
  productBox?: FracBox; // where the product is on backgroundUrl; text stays clear of it
  sourceUrl?: string; // the first background, so a resize never compounds earlier ones
  sourceBox?: FracBox;
  // Set transiently when a background edit is proposed but awaiting confirmation.
  pendingEdit?: { changes: string[]; next: Partial<AdRenderState> } | null;
}

// The user's saved default logo (brand_profiles.logo_url) — applied when no
// logo was uploaded for this specific ad, so they upload once.
function defaultLogoUrl(brand: Record<string, unknown>): string | undefined {
  return typeof brand.logo_url === "string" && brand.logo_url ? brand.logo_url : undefined;
}

// Target canvas + nearest Ideogram aspect for a brief's aspect ratio (Part D).
// Ideogram renders the nearest supported ratio; Sharp cover-crops to the exact
// pixels, and the archetype's aspectOverrides re-anchor the text.
export type CanvasSpec = { w: number; h: number; ideogram: IdeogramAspect };
export function canvasFor(aspectRatio?: string): CanvasSpec {
  switch (aspectRatio) {
    case "4:5":
      return { w: 1080, h: 1350, ideogram: "ASPECT_4_5" };
    case "9:16":
      return { w: 1080, h: 1920, ideogram: "ASPECT_9_16" };
    case "1.91:1":
      return { w: 1200, h: 628, ideogram: "ASPECT_16_9" };
    case "16:9":
      return { w: 1200, h: 675, ideogram: "ASPECT_16_9" };
    default: // "1:1"
      return { w: 1080, h: 1080, ideogram: "ASPECT_1_1" };
  }
}

export async function generateAd(
  brand: Record<string, unknown>,
  brief: AdBrief,
  seed: string
): Promise<GeneratedAd> {
  if (!brief.copy) throw new Error("generateAd: brief.copy required");
  if (!brief.color) throw new Error("generateAd: brief.color required");

  const lever = brief.lever ?? pickLever(seed);
  const colors = resolveCombo(brief.color, brand);
  const isExact =
    brief.productSource === "upload" && brief.mode === "exact" && !!brief.photoUrl;
  const stratege = isStrategeBrand(brand);
  const palette = stratege
    ? pickStrategePalette(fnv1a(seed))
    : { bg: colors[0], accent: colors[1], text: "" };

  // Hero product ONLY when explicitly provided: exact photo → remix; lookalike
  // photo → its vision description; text → the product the user named. Never the
  // stored brand.product (that's a category → would hallucinate a hero).
  const heroSubject = isExact
    ? undefined
    : brief.productDescription?.trim() || brief.productName?.trim() || undefined;

  const r = await renderFullCanvasAd({
    copy: brief.copy,
    seed,
    side: lever.side,
    brandLocked: stratege,
    palette,
    product: heroSubject,
    render: lever.render,
    photoUrl: isExact ? brief.photoUrl : undefined,
  });

  return {
    url: r.url,
    copy: brief.copy,
    mode: brief.mode ?? "text",
    color: brief.color,
    lever,
    archetype: r.archetype,
    fallback: r.fallback,
    state: r.state,
    debug: {
      prompt: r.prompt,
      levers: {
        stratege,
        deterministicText: true,
        colors: stratege ? "brand-locked" : colors,
        side: lever.side,
        render: lever.render,
        archetype: r.archetype,
      },
    },
  };
}

// ─── Dual-input "Describe" flow ─────────────────────────────────────────────
// The Image Studio textarea is the source of truth: parse it → fill nulls with
// smart defaults from the brand → auto-write copy → build the prompt → render.
export interface DescribeOptions {
  description: string; // final textarea content (palettes/styles/chips + free text)
  photoUrl?: string; // optional uploaded product photo
  mode?: AdMode; // exact | lookalike (only meaningful with a photo)
  productDescription?: string; // optional vision description for lookalike
  useBrandLogo?: boolean; // opt-in: place the saved brand logo (brand_profiles.logo_url)
  poster?: boolean; // Ideogram-native poster mode (only honoured when POSTER_MODE=1)
  avoidStyles?: string[]; // the user's recent ad styles, so the next one differs
  // ── ResolvedBrief overrides (the interpretation layer, when present) ──
  brief?: {
    productSource?: "uploaded" | "named" | "none";
    productName?: string;
    productPhotoUrl?: string; // role=product_photo → Sharp-composited hero
    logoUrl?: string; // role=logo → Sharp places it, never sent to Ideogram
    mood?: string;
    archetype?: Archetype; // chosen display-typography layout (else auto-picked)
    aspectRatio?: string; // Part D
    copy?: Partial<AdCopy>;
    price?: string;
    discount?: string;
    oldPrice?: string; // poster mode
    urgency?: string; // poster mode
    finePrint?: string; // poster mode
    posterPreset?: string; // poster mode: preset id
  };
}

export async function generateFromDescription(
  brand: Record<string, unknown>,
  opts: DescribeOptions,
  seed: string
): Promise<GeneratedAd> {
  const parsed = await parseDescription(opts.description);
  const merged = mergeWithDefaults(parsed, brand, seed);
  const brief = opts.brief;

  const product = String(brand.product ?? "the product").slice(0, 120);
  // Copy: the interpreted brief wins; otherwise auto-write.
  let copy: AdCopy;
  if (brief?.copy?.headline) {
    copy = {
      headline: brief.copy.headline,
      subhead: brief.copy.subhead ?? "",
      cta: brief.copy.cta ?? null,
      bullets: brief.copy.bullets,
    };
  } else {
    const written = await writeAdCopy({ product, description: opts.description, brand, request: opts.description });
    copy = {
      headline: merged.headline_text || written.headline,
      subhead: written.subhead,
      cta: written.cta,
      bullets: brief?.copy?.bullets, // a bullets-only brief keeps its checklist
    };
  }

  const isExact = !!opts.photoUrl && opts.mode === "exact";
  const stratege = isStrategeBrand(brand);

  // Poster mode (flagged): Ideogram draws the whole poster. Stratège's own ads
  // always stay on the Sharp path (brand locks), as do screenshot ads.
  if (opts.poster && posterEnabled() && !stratege && !isExact && !brief?.productPhotoUrl) {
    return generateStyledPosterAd(brand, opts, parsed.product || undefined, merged.colors, seed);
  }
  if (opts.poster && posterEnabled() && !stratege) {
    return generatePosterAd({
      brand,
      copy,
      colors: merged.colors,
      lever: pickLever(seed),
      product: String(brief?.productName || parsed.product || brand.product || "the product").slice(0, 120),
      description: opts.productDescription,
      photoUrl: isExact ? opts.photoUrl : undefined,
      aspectRatio: brief?.aspectRatio,
      extras: {
        price: brief?.price,
        discount: brief?.discount,
        oldPrice: brief?.oldPrice,
        urgency: brief?.urgency,
        finePrint: brief?.finePrint,
      },
      logoUrl: brief?.logoUrl ?? (opts.useBrandLogo ? defaultLogoUrl(brand) : undefined),
      presetId: brief?.posterPreset,
      mode: opts.mode,
      parsed,
      merged,
    });
  }

  const palette = stratege
    ? pickStrategePalette(fnv1a(seed))
    : { bg: merged.colors[0], accent: merged.colors[1], text: "" };

  // Hero product ONLY when explicitly provided. Brief contract first:
  //   uploaded → Sharp composites the photo (abstract bg only, no hero prompt);
  //   named    → render exactly that; none → abstract, never invent.
  // Legacy (no brief): exact photo → remix; lookalike → vision description;
  // else the product NAMED in the description text. Never brand.product.
  let heroSubject: string | undefined;
  if (brief?.productSource === "none" || brief?.productSource === "uploaded") {
    heroSubject = undefined;
  } else if (brief?.productSource === "named") {
    heroSubject = brief.productName?.trim() || undefined;
  } else if (!isExact) {
    heroSubject = opts.productDescription?.trim() || parsed.product?.trim() || undefined;
  }

  const r = await renderFullCanvasAd({
    copy,
    seed,
    side: merged.side,
    brandLocked: stratege,
    palette,
    product: heroSubject,
    render: merged.render,
    photoUrl: isExact ? opts.photoUrl : undefined,
    mood: brief?.mood ?? merged.mood,
    productPhotoUrl: brief?.productPhotoUrl,
    // Logo is opt-in: an uploaded logo for THIS ad, or the saved brand logo only
    // when the user explicitly asked for it. Never auto-added to every ad.
    logoUrl: brief?.logoUrl ?? (opts.useBrandLogo ? defaultLogoUrl(brand) : undefined),
    archetype: brief?.archetype,
    aspectRatio: brief?.aspectRatio,
    price: brief?.price,
    discount: brief?.discount,
  });

  return {
    url: r.url,
    copy,
    mode: opts.mode ?? "text",
    color: "brand",
    lever: pickLever(seed),
    archetype: r.archetype,
    fallback: r.fallback,
    state: r.state,
    debug: {
      prompt: r.prompt,
      parsedFields: parsed,
      mergedFields: stratege ? { ...merged, colors: "brand-locked" } : merged,
      levers: {
        stratege,
        deterministicText: true,
        colors: stratege ? "brand-locked" : merged.colors,
        side: merged.side,
        render: merged.render,
        mood: brief?.mood ?? merged.mood,
        archetype: r.archetype,
        briefProduct: brief?.productSource ?? "(legacy)",
      },
    },
  };
}

// ─── Poster mode (flagged: POSTER_MODE=1 + poster:true) ──────────────────────
// Ideogram draws ONLY the headline, subheadline and hero (default 4:5) and leaves
// the bottom zone empty. lib/poster-extras.ts then draws everything factual
// (price, old price, discount badge, checklist, urgency, CTA, fine print, the
// user's real logo) in code. The Ideogram image is stored WITHOUT the code layer,
// so an extras edit re-renders instantly with no Ideogram call and no credit
// (rerenderPoster). Changing the headline/subhead itself needs a new generation.
export async function generatePosterAd(opts: {
  brand: Record<string, unknown>;
  copy: AdCopy;
  colors: [string, string];
  lever: AdLever;
  product: string;
  description?: string;
  photoUrl?: string; // present → remix (keep the real product)
  aspectRatio?: string;
  presetId?: string;
  extras?: Omit<PosterExtras, "cta" | "bullets">; // price, oldPrice, discount, urgency, finePrint
  logoUrl?: string; // the user's real uploaded logo — never sent to Ideogram
  mode?: AdMode;
  parsed?: unknown;
  merged?: unknown;
  maxRetries?: number; // vision-check regenerations (default 2)
}): Promise<GeneratedAd> {
  const { brand, colors, lever, product, photoUrl } = opts;
  const aspect = opts.aspectRatio ?? POSTER_DEFAULT_ASPECT;
  const canvas = canvasFor(aspect);
  const preset = getPosterPreset(opts.presetId ?? POSTER_PRESET_IDS[fnv1a(JSON.stringify(lever)) % POSTER_PRESET_IDS.length]);

  // Factual extras: CTA from the copy, checklist from the interpreter or writer.
  const bullets =
    opts.copy.bullets && opts.copy.bullets.length
      ? opts.copy.bullets
      : await writeBullets({ product, description: opts.description, brand });
  // Offer text is drawn exactly as supplied.
  const extras: PosterExtras = {
    ...opts.extras,
    cta: opts.copy.cta,
    bullets,
  };
  const copy: AdCopy = { ...opts.copy, bullets };

  // Reserve exactly as much empty zone as the extras need (≥ the preset default).
  const zoneFrac = requiredZoneFrac(extras, preset, !!opts.logoUrl, canvas.h === 1080 ? 1080 : 2240, 1792);
  const maxRetries = opts.maxRetries ?? 2;
  const history: { attempt: number; ok: boolean; checked: boolean; issues: string[] }[] = [];

  let baseBuf: Buffer | undefined;
  let prompt = "";
  let fallback = false;
  let verification: PosterVerification | undefined;
  let retryNote: string | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    prompt = buildPosterPrompt({
      product,
      description: opts.description,
      copy,
      colors,
      lever,
      headlineFontPhrase: preset.headlineFontPhrase,
      emptyZoneFrac: zoneFrac,
      forRemix: !!photoUrl,
      retryNote,
    });
    logPromptConsole(prompt);

    const result = photoUrl
      ? await remixImage({
          prompt,
          imageBuffer: await loadImageBuffer(photoUrl),
          imageWeight: REMIX_IMAGE_WEIGHT,
          aspectRatio: canvas.ideogram,
          resolution: V4_RESOLUTION[canvas.ideogram],
        })
      : await generateImages({
          prompt,
          count: 1,
          aspectRatio: canvas.ideogram,
          resolution: V4_RESOLUTION[canvas.ideogram],
        });
    fallback = result.fallback;
    baseBuf = await loadImageBuffer(result.urls[0]);

    // Placeholder images (no Ideogram key) have no real text — skip the check.
    if (result.fallback) break;

    verification = await verifyPosterText(
      baseBuf,
      { headline: copy.headline, subhead: copy.subhead },
      { marginFrac: 0.06, zoneFrac }
    );
    history.push({ attempt, ok: verification.ok, checked: verification.checked, issues: verification.issues });
    if (verification.issues.length) console.warn("[ad-check]", { attempt, issues: verification.issues });
    if (!verification.checked) break; // the checker itself is unavailable
    // A layout advisory earns one regeneration only; spelling and margins keep their own limit.
    const advisory = attempt === 0 ? advisoryNote(verification.issues) : undefined;
    if (verification.ok && !advisory) break;
    retryNote = (advisory ? advisory + " " : "") + `IMPORTANT: spell the headline EXACTLY "${copy.headline}" and the subheadline EXACTLY "${copy.subhead}", letter for letter, and keep every letter inside a 6% margin from all edges.`;
  }

  // Store the Ideogram image UNTOUCHED (no code text on it) — the edit path re-draws over it.
  const backgroundUrl = await storeImage(baseBuf!, "jpg");

  const state: PosterRenderState = {
    v: 4,
    backgroundUrl,
    presetId: preset.id,
    aspectRatio: aspect,
    zoneFrac,
    headline: copy.headline,
    subhead: copy.subhead,
    extras,
    logoUrl: opts.logoUrl,
  };
  const { url, drawn, warnings, accent, layout } = await renderPosterState(state, baseBuf);
  await logPromptFile(prompt, url);

  return {
    url,
    copy,
    mode: opts.mode ?? "text",
    color: "brand",
    lever,
    archetype: "HERO_TYPE",
    fallback,
    posterState: { ...state, extras: drawn },
    debug: {
      prompt,
      parsedFields: opts.parsed,
      mergedFields: opts.merged,
      levers: {
        renderMode: "poster",
        preset: preset.id,
        aspect,
        zoneFrac,
        accent,
        layout,
        warnings,
        verification,
        attempts: history.length || 1,
        verificationHistory: history,
        colors,
        font: lever.font,
      },
    },
  };
}

// Draw the code layer for a poster state over its stored Ideogram image.
async function renderPosterState(state: PosterRenderState, baseBuf?: Buffer) {
  const base = baseBuf ?? (await loadImageBuffer(state.backgroundUrl));
  let logo: Buffer | undefined;
  if (state.logoUrl) {
    try {
      logo = await loadImageBuffer(state.logoUrl);
    } catch {
      /* optional */
    }
  }
  const r = await drawPosterExtras(base, {
    extras: state.extras,
    presetId: state.presetId,
    zoneFrac: state.zoneFrac,
    accent: state.accent,
    ctaLook: state.ctaLook,
    logo,
    logoCorner: state.logoCorner,
  });
  const url = await storeImage(r.buffer, "jpg");
  return { url, drawn: r.drawn, warnings: r.warnings, accent: r.accent, layout: r.layout };
}

// FREE text edit for a poster ad: change price / old price / discount / urgency /
// checklist / CTA / fine print / logo corner, re-drawing ONLY the code layer over
// the stored Ideogram image. No Ideogram call, no credit.
export async function rerenderPoster(
  state: PosterRenderState,
  patch: Partial<PosterExtras> & { logoCorner?: PosterRenderState["logoCorner"] }
): Promise<{ url: string; state: PosterRenderState; warnings: string[] }> {
  const { logoCorner, ...extraPatch } = patch;
  const next: PosterRenderState = {
    ...state,
    extras: { ...state.extras, ...extraPatch },
    logoCorner: logoCorner ?? state.logoCorner,
  };
  const r = await renderPosterState(next);
  return { url: r.url, state: { ...next, extras: r.drawn }, warnings: r.warnings };
}

// ─── Phase 1 styled ad (poster mode) ────────────────────────────────────────
// Distinct style per business, prompt driven by details + goal + offer, offer text
// drawn by code exactly as the founder typed it. See lib/ad-create.ts.
async function generateStyledPosterAd(
  brand: Record<string, unknown>,
  opts: DescribeOptions,
  namedProduct: string | undefined,
  colors: [string, string],
  seed: string
): Promise<GeneratedAd> {
  const brief = opts.brief;
  const warnings: string[] = [];
  // The interpreter is a language model: keep a price/discount only if the founder typed it.
  const typed = (v: string | undefined, label: string) => {
    if (!v) return undefined;
    if (opts.description.includes(v)) return v;
    warnings.push(`${label} "${v}" was not in your words, so it was left off.`);
    return undefined;
  };
  const logoUrl = brief?.logoUrl ?? (opts.useBrandLogo ? defaultLogoUrl(brand) : undefined);
  let logo: Buffer | undefined;
  if (logoUrl) {
    try {
      logo = await loadImageBuffer(logoUrl);
    } catch {
      warnings.push("Your logo could not be read.");
    }
  }

  let fallback = false;
  const ad = await createStyledAd(
    {
      business: {
        name: String(brand.brand_name ?? "Our business"),
        product: String(brief?.productName || namedProduct || brand.product || ""),
        audience: String(brand.target_audience ?? "") || undefined,
        location: String(brand.city ?? "") || undefined,
      },
      brand,
      goal: goalFrom(brand.goal),
      offer: {
        price: typed(brief?.price, "Price"),
        oldPrice: brief?.oldPrice,
        discount: typed(brief?.discount, "Discount"),
        date: brief?.urgency,
      },
      colors,
      logo,
      seed,
      avoidStyles: opts.avoidStyles,
    },
    {
      render: async ({ prompt, resolution }) => {
        logPromptConsole(prompt);
        const r = await generateImages({ prompt, count: 1, resolution });
        fallback = r.fallback;
        return loadImageBuffer(r.urls[0]);
      },
      check: async (image, expected) => {
        if (fallback) return { ok: true, spellingOk: true, issues: [] };
        const v = await verifyPosterText(image, expected);
        return { ok: v.ok, spellingOk: !v.checked || !!(v.headlineOk && v.subheadOk), issues: v.issues };
      },
    }
  );

  const url = await storeImage(ad.image, "jpg");
  const backgroundUrl = await storeImage(ad.base, "jpg");
  await logPromptFile(ad.prompt, url);

  return {
    url,
    copy: { headline: ad.headline, subhead: ad.subhead, cta: ad.extras.cta ?? null },
    mode: "text",
    color: "brand",
    lever: pickLever(seed),
    archetype: "HERO_TYPE",
    fallback,
    posterState: {
      v: 4, backgroundUrl, presetId: ad.presetId, aspectRatio: "4:5", zoneFrac: ad.zoneFrac,
      headline: ad.headline, subhead: ad.subhead, extras: ad.extras, accent: ad.accent, ctaLook: ad.ctaLook, logoUrl,
    },
    debug: {
      prompt: ad.prompt,
      levers: { renderMode: "styled", styleId: ad.styleId, layout: ad.layout, kind: ad.kind, imageCalls: ad.imageCalls, copySource: ad.copySource, warnings: [...warnings, ...ad.warnings] },
    },
  };
}

// ─── Screenshot / SaaS ad (Problem 2) ───────────────────────────────────────
// The real screenshot stays pixel-perfect: Ideogram makes only the background +
// text (mockup side left empty), then we composite the framed screenshot on top
// with Sharp.
const AD_SIZE = 1080;

export interface ScreenshotAdOptions {
  description: string;
  screenshotUrl: string;
  frameType: FrameType;
}

export async function generateScreenshotAd(
  brand: Record<string, unknown>,
  opts: ScreenshotAdOptions,
  seed: string
): Promise<GeneratedAd> {
  // 1) Frame the screenshot.
  const shotBuf = await loadImageBuffer(opts.screenshotUrl);
  const framed = await compositeScreenshotInFrame(shotBuf, opts.frameType);

  // 2) Vision describe (downscaled) so copy matches the product.
  let visionDesc = "";
  try {
    const small = await sharp(shotBuf).resize({ width: 1024, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    visionDesc = await describeScreenshot(`data:image/jpeg;base64,${small.toString("base64")}`);
  } catch {
    /* vision optional */
  }

  // 3) Colors/side/bg/font from the description + brand (reuse the studio engine).
  const parsed = await parseDescription(opts.description);
  const merged = mergeWithDefaults(parsed, brand, seed);
  const mockupSide: "left" | "right" = merged.side === "left" ? "left" : "right";

  // 4) Copy (Stratège voice / SaaS voice, with the 2-3 word split cap).
  const product = String(brand.product ?? "your product").slice(0, 120);
  const copy = await writeAdCopy({ product, description: visionDesc, brand, screenshot: true, request: opts.description });

  // 5) DETERMINISTIC SPLIT LAYOUT. Ideogram makes ONLY a text-free background;
  //    the framed screenshot and the text are composited by us afterward, so
  //    placement is guaranteed (no reliance on Ideogram obeying instructions).
  const stratege = isStrategeBrand(brand);
  const textSide: "left" | "right" = mockupSide === "left" ? "right" : "left";
  const palette = stratege
    ? pickStrategePalette(fnv1a(seed))
    : { bg: merged.colors[0], accent: merged.colors[1], text: "" };

  // FLAT Sharp brand-color field for ALL screenshot ads — exact palette, no
  // Ideogram (zero stray marks / color drift, zero API cost, instant). Then
  // composite the framed screenshot + Sharp text on top.
  const prompt = "(flat Sharp brand-color background — no Ideogram)";
  const fallback = false;
  const bg = await sharp({
    create: { width: AD_SIZE, height: AD_SIZE, channels: 3, background: hexToRgb(palette.bg) },
  })
    .jpeg({ quality: 95 })
    .toBuffer();

  // The framed screenshot sits in the lower 60%; the copy goes in the free space.
  const { image: composited, box: productBox } = await placeInLowerArea(bg, framed.buffer, AD_SIZE, AD_SIZE);
  // Persist the pre-text background (flat field + framed screenshot) so a
  // text-only edit can re-render over these exact pixels (Part C).
  const backgroundUrl = await storeImage(composited, "jpg");

  // 6b) Draw headline + subhead + CTA on the text side, inside a 5% safe zone,
  //     in the brand serif — guaranteed placement.
  const finalBuf = await drawSplitAdText(composited, {
    productBox,
    textSide,
    headline: copy.headline,
    subhead: copy.subhead,
    cta: copy.cta,
    palette: { bg: palette.bg, accent: palette.accent, text: palette.text },
  });
  const url = await storeImage(finalBuf, "jpg");
  await logPromptFile(prompt, url);

  const state: AdRenderState = {
    v: 3,
    backgroundUrl,
    brandLocked: stratege,
    palette: { bg: palette.bg, accent: palette.accent, text: palette.text },
    textSide,
    side: merged.side,
    seed,
    archetype: "HERO_LEFT",
    copy,
    // A screenshot ad's background is a composed device frame, not an Ideogram
    // field — only text-side edits are meaningful (no mood/product regen).
    productPhotoUrl: opts.screenshotUrl,
    productBox,
    sourceUrl: backgroundUrl,
    sourceBox: productBox,
  };
  return {
    url,
    copy,
    mode: "text",
    color: "brand",
    lever: pickLever(seed),
    archetype: "HERO_LEFT",
    fallback,
    state,
    debug: {
      prompt,
      parsedFields: { visionDesc, frameType: opts.frameType, mockupSide, textSide },
      mergedFields: merged,
      levers: { palette, mockupSide, textSide, frameType: opts.frameType },
    },
  };
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16) || 0,
    g: parseInt(h.slice(2, 4), 16) || 0,
    b: parseInt(h.slice(4, 6), 16) || 0,
  };
}

// Full-canvas ad (any brand): Ideogram renders a TEXT-FREE background — a hero
// scene (Stratège), a NAMED product (user), an abstract mood field, or a remix
// of the real product photo — then Sharp composites the uploaded product photo
// (if any), the logo (if any), and the copy inside the 5% safe zone.
async function renderFullCanvasAd(opts: {
  copy: AdCopy;
  seed: string;
  side: AdLever["side"];
  brandLocked: boolean;
  palette: { bg: string; accent: string; text: string };
  product?: string;
  render?: string;
  photoUrl?: string; // present → remix (keep the real product) — legacy exact mode
  mood?: string | null;
  productPhotoUrl?: string; // brief role=product_photo → Sharp-composited hero
  logoUrl?: string; // brief role=logo → Sharp places it bottom corner
  archetype?: Archetype; // chosen layout (else auto-picked from seed+mood)
  aspectRatio?: string; // Part D: "1:1" | "4:5" | "9:16" | "1.91:1" | "16:9"
  price?: string;
  discount?: string;
}): Promise<{ url: string; fallback: boolean; prompt: string; archetype: Archetype; state: AdRenderState }> {
  const { copy, seed, side, brandLocked, palette, product, render, photoUrl, mood, productPhotoUrl, logoUrl } = opts;
  const textSide: "left" | "right" = side === "left" ? "left" : "right";
  const forRemix = !!photoUrl;

  // Resolve the display-typography archetype. Copy-heavy briefs → TEXT_HEAVY;
  // otherwise a seeded, mood-compatible pick. The config drives all Sharp geometry.
  const moodKey: Mood = isMood(mood) ? mood : "bold";
  const chosenArchetype: Archetype =
    opts.archetype ??
    pickArchetype(seed, moodKey, { copyHeavy: isCopyHeavy({ benefits: copy.bullets, price: opts.price }) });
  const archCfg = resolveArchetypeConfig(chosenArchetype, opts.aspectRatio);
  const { w: W, h: H, ideogram: ideoAspect } = canvasFor(opts.aspectRatio);

  const prompt = buildBackgroundPrompt({
    bg: palette.bg,
    accent: palette.accent,
    textSide,
    seed,
    brandLocked,
    // A Sharp-composited product photo means the BACKGROUND must stay abstract.
    product: productPhotoUrl ? undefined : product,
    render,
    forRemix,
    mood,
    aspectRatio: opts.aspectRatio,
  });
  logPromptConsole(prompt);

  // Logo: loaded here (fs/network), drawn by the text overlay — never Ideogram.
  let logoBuf: Buffer | undefined;
  if (logoUrl) {
    try {
      logoBuf = await loadImageBuffer(logoUrl);
    } catch {
      /* optional */
    }
  }

  // Does the model have to draw something the text must avoid?
  const drawsSubject = !productPhotoUrl && (forRemix || brandLocked || !!product?.trim());
  const remixSource = forRemix ? await loadImageBuffer(photoUrl!) : undefined;

  let layers: Layers | undefined;
  const drawText = (image: Buffer, productBox?: FracBox) =>
    drawSplitAdText(image, {
      onLayout: (l) => (layers = l),
      productBox,
      textSide,
      headline: copy.headline,
      subhead: copy.subhead,
      cta: copy.cta,
      palette,
      logo: logoBuf,
      archetype: archCfg,
      benefits: copy.bullets,
      price: opts.price,
      discount: opts.discount,
    });

  // Generate, check the product is whole and leaves room for the text; retry at most twice.
  const attempt = async () => {
    const result = remixSource
      ? await remixImage({ prompt, imageBuffer: remixSource, imageWeight: REMIX_IMAGE_WEIGHT, aspectRatio: ideoAspect })
      : await generateImages({ prompt, count: 1, aspectRatio: ideoAspect });
    let bg = await sharp(await loadImageBuffer(result.urls[0]))
      .resize(W, H, { fit: "cover" })
      .toBuffer();
    let productBox: FracBox | undefined;
    if (productPhotoUrl) {
      // An uploaded product photo is composited by us, so its box is exact.
      const framed = await compositeScreenshotInFrame(await loadImageBuffer(productPhotoUrl), "floating");
      ({ image: bg, box: productBox } = await placeInLowerArea(bg, framed.buffer, W, H));
    } else if (drawsSubject && !result.fallback) {
      // (placeholder pictures have no product to check)
      const found = await detectProductBox(bg);
      if (!found || isCutOff(found)) throw new PlacementError();
      productBox = found;
    }
    return { result, bg, productBox, final: await drawText(bg, productBox) };
  };

  const { result, bg, productBox, final } = await withPlacementRetries(attempt, drawsSubject ? PLACEMENT_RETRIES : 0);

  // Persist the pre-text background so a text-only edit can re-render Sharp over
  // these exact pixels later with NO Ideogram call and NO credit (Part C).
  const backgroundUrl = await storeImage(bg, "jpg");
  const url = await storeImage(final, "jpg");
  await logPromptFile(prompt, url);

  const state: AdRenderState = {
    v: 3,
    backgroundUrl,
    brandLocked,
    palette,
    textSide,
    side,
    seed,
    render,
    archetype: chosenArchetype,
    aspectRatio: opts.aspectRatio,
    mood: mood ?? undefined,
    copy,
    price: opts.price,
    discount: opts.discount,
    logoUrl,
    productPhotoUrl,
    productName: product,
    layers,
    productBox,
    sourceUrl: backgroundUrl,
    sourceBox: productBox,
  };
  return { url, fallback: result.fallback, prompt, archetype: chosenArchetype, state };
}

// ─── Part C: conversational-editing re-renders ───────────────────────────────

// Re-draw the text/logo layer over a previously stored background — the FREE
// path for a text-side edit (copy / archetype / logo slot). No Ideogram call,
// no credit, and the background pixels are byte-identical to the original.
export async function rerenderOverBackground(
  state: AdRenderState
): Promise<{ url: string; state: AdRenderState }> {
  const bg = await loadImageBuffer(state.backgroundUrl);
  let logoBuf: Buffer | undefined;
  if (state.logoUrl) {
    try {
      logoBuf = await loadImageBuffer(state.logoUrl);
    } catch {
      /* optional */
    }
  }
  let layers: Layers | undefined;
  const final = await drawSplitAdText(bg, {
    onLayout: (l) => (layers = l),
    productBox: state.productBox,
    headlineScale: state.headlineScale,
    textSide: state.textSide,
    headline: state.copy.headline,
    subhead: state.copy.subhead ?? "",
    cta: state.copy.cta,
    palette: state.palette,
    logo: logoBuf,
    logoCorner: state.logoCorner,
    archetype: resolveArchetypeConfig(state.archetype, state.aspectRatio),
    benefits: state.copy.bullets,
    price: state.price,
    discount: state.discount,
  });
  const url = await storeImage(final, "jpg");
  return { url, state: { ...state, layers, pendingEdit: null } };
}

// Resize: crop the stored picture to the new shape and redraw the text. No image call, no credit.
export async function resizeAd(state: AdRenderState, aspectRatio: string) {
  const { w, h } = canvasFor(aspectRatio);
  if (state.productBox) {
    // Never crop a product: fit the original whole, shrinking it if the text needs more room.
    const sourceUrl = state.sourceUrl ?? state.backgroundUrl;
    const sourceBox = state.sourceBox ?? state.productBox;
    const source = await loadImageBuffer(sourceUrl);
    for (const shrink of [1, 0.85, 0.7]) {
      const fitted = await fitWithoutCrop(source, sourceBox, w, h, shrink);
      try {
        return await rerenderOverBackground({
          ...state,
          aspectRatio,
          sourceUrl,
          sourceBox,
          productBox: fitted.box,
          backgroundUrl: await storeImage(fitted.image, "jpg"),
        });
      } catch (e) {
        if (!(e instanceof PlacementError) || shrink === 0.7) throw e;
      }
    }
  }
  const bg = await sharp(await loadImageBuffer(state.backgroundUrl))
    .resize(w, h, { fit: "cover", position: sharp.strategy.attention })
    .jpeg({ quality: 95 })
    .toBuffer();
  return rerenderOverBackground({ ...state, aspectRatio, backgroundUrl: await storeImage(bg, "jpg") });
}

// Regenerate the Ideogram background for a background-side edit (mood / product),
// keeping the same copy, archetype, palette and layout. Costs 1 credit.
export async function regenerateFromState(state: AdRenderState): Promise<GeneratedAd> {
  const r = await renderFullCanvasAd({
    copy: state.copy,
    seed: state.seed,
    side: state.side,
    brandLocked: state.brandLocked,
    palette: state.palette,
    product: state.productPhotoUrl ? undefined : state.productName,
    render: state.render,
    mood: state.mood,
    productPhotoUrl: state.productPhotoUrl,
    logoUrl: state.logoUrl,
    archetype: state.archetype,
    aspectRatio: state.aspectRatio,
    price: state.price,
    discount: state.discount,
  });
  let nextState: AdRenderState = { ...r.state, logoCorner: state.logoCorner, pendingEdit: null };
  let url = r.url;
  if (state.headlineScale) {
    ({ url, state: nextState } = await rerenderOverBackground({ ...nextState, headlineScale: state.headlineScale }));
  }
  return {
    url,
    copy: state.copy,
    mode: "text",
    color: "brand",
    lever: pickLever(state.seed),
    archetype: r.archetype,
    fallback: r.fallback,
    state: nextState,
    debug: { prompt: r.prompt, levers: { regen: true, mood: state.mood, archetype: r.archetype } },
  };
}

// Stored per generated message so an edit can regenerate without re-asking.
export interface AdImageMeta {
  v: 2;
  productName?: string;
  productDescription?: string;
  photoUrl?: string;
  mode: AdMode | "text";
  color: ColorCombo;
  copy: AdCopy;
  lever: AdLever;
}

// Regenerate an existing ad with patched copy (and/or color), reusing the same
// product, mode, and lever so the design stays consistent.
export async function editAd(
  brand: Record<string, unknown>,
  meta: AdImageMeta,
  patchedCopy: AdCopy,
  color?: ColorCombo
): Promise<GeneratedAd> {
  const brief: AdBrief = {
    v: 2,
    request: "",
    productSource: meta.photoUrl ? "upload" : "text",
    productName: meta.productName,
    productDescription: meta.productDescription,
    photoUrl: meta.photoUrl,
    mode: meta.mode === "text" ? undefined : meta.mode,
    color: color ?? meta.color,
    copy: patchedCopy,
    lever: meta.lever,
  };
  return generateAd(brand, brief, JSON.stringify(meta.lever));
}
