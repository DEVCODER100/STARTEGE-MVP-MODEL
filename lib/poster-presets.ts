// ─────────────────────────────────────────────────────────────────────────────
// POSTER PRESETS — the look of poster mode, distilled from benchmark/style-recipes.json.
// This is the MINIMAL set needed by the code-drawn extras layer (fonts, CTA look,
// empty-zone size). Scene vocabulary / lighting phrases per preset come later.
// Pure data, no imports.
// ─────────────────────────────────────────────────────────────────────────────

export type CtaLook = "glow" | "gradient" | "flat" | "flatLight";

export type PosterFontKey = "inter" | "anton" | "archivo" | "orbitron" | "barlow" | "fraunces";

export interface PosterPreset {
  id: string;
  name: string;
  benchmark: string; // which benchmark image it was distilled from
  headlineFontPhrase: string; // goes into the Ideogram prompt (Ideogram draws the headline)
  displayFont: PosterFontKey; // code layer: price + CTA
  bodyFont: PosterFontKey; // code layer: checklist, urgency, fine print
  ctaLook: CtaLook;
  tracking: number; // letter-spacing for small caps lines, in em (e.g. 0.18)
  emptyZoneFrac: number; // bottom share of the canvas Ideogram must leave empty
}

export const POSTER_PRESETS: Record<string, PosterPreset> = {
  dark_studio_glow: {
    id: "dark_studio_glow",
    name: "Dark studio glow",
    benchmark: "1000057643.jpg",
    headlineFontPhrase: "heavy geometric grotesk sans-serif",
    displayFont: "inter",
    bodyFont: "inter",
    ctaLook: "glow",
    tracking: 0.12,
    emptyZoneFrac: 0.2,
  },
  neon_gaming: {
    id: "neon_gaming",
    name: "Neon gaming",
    benchmark: "1000057644.jpg",
    headlineFontPhrase: "extended futuristic display sans-serif with squared letterforms",
    displayFont: "orbitron",
    bodyFont: "orbitron",
    ctaLook: "gradient",
    tracking: 0.28,
    emptyZoneFrac: 0.2,
  },
  sale_duotone: {
    id: "sale_duotone",
    name: "Sale duotone",
    benchmark: "1000057645.jpg",
    headlineFontPhrase: "ultra-heavy tight grotesk sans-serif",
    displayFont: "archivo",
    bodyFont: "inter",
    ctaLook: "flatLight",
    tracking: 0.3,
    emptyZoneFrac: 0.2,
  },
  poster_diagonal: {
    id: "poster_diagonal",
    name: "Poster diagonal",
    benchmark: "1000057646.jpg",
    headlineFontPhrase: "ultra-condensed heavy grotesk sans-serif",
    displayFont: "anton",
    bodyFont: "barlow",
    ctaLook: "flat",
    tracking: 0.06,
    emptyZoneFrac: 0.2,
  },
  soft_serif: {
    id: "soft_serif",
    name: "Soft serif",
    benchmark: "-",
    headlineFontPhrase: "warm soft serif",
    displayFont: "fraunces",
    bodyFont: "inter",
    ctaLook: "flat",
    tracking: 0.04,
    emptyZoneFrac: 0.2,
  },
  centered_spotlight: {
    id: "centered_spotlight",
    name: "Centered spotlight",
    benchmark: "1000057647.jpg",
    headlineFontPhrase: "bold geometric sans-serif",
    displayFont: "inter",
    bodyFont: "inter",
    ctaLook: "flat",
    tracking: 0.1,
    emptyZoneFrac: 0.2,
  },
};

export const POSTER_PRESET_IDS = Object.keys(POSTER_PRESETS);

export function getPosterPreset(id?: string | null): PosterPreset {
  return (id && POSTER_PRESETS[id]) || POSTER_PRESETS.dark_studio_glow;
}
