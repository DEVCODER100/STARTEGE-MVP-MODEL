import { fnv1a } from "./prompt-constants";

// ─────────────────────────────────────────────────────────────────────────────
// AD STYLES (Phase 1) — clearly different looks. Each style fixes its own scene,
// light, composition, headline lettering, code fonts and LAYOUT, so two ads in
// different styles share almost nothing. Selection is by business category and
// never repeats the user's previous style. Pure data + picking (no I/O).
// ─────────────────────────────────────────────────────────────────────────────

export type BusinessKind = "food" | "fitness" | "education" | "fashion" | "software" | "beauty" | "home" | "tech" | "general";

// How the factual layer (price, offer, CTA, logo) sits on the ad:
//   panel — Ideogram renders a square; code adds a solid band underneath. Cannot cover the product.
//   card  — full-bleed 4:5 with a floating solid card over the reserved bottom zone.
//   overlay — text straight on the reserved zone.
// card/overlay fall back to a shrink-and-panel composition if the zone is not clear.
export type AdLayout = "panel" | "card" | "overlay";

export interface AdStyle {
  id: string;
  label: string;
  layout: AdLayout;
  presetId: string; // code fonts + CTA look (lib/poster-presets.ts)
  headlineFont: string; // lettering Ideogram should use
  showsProduct: boolean;
  scene: (subject: string) => string;
  light: string;
  background: (a: string, b: string) => string;
  panelTone: "brand" | "light" | "dark";
}

export const AD_STYLES: Record<string, AdStyle> = {
  studio_spotlight: {
    id: "studio_spotlight", label: "Studio spotlight", layout: "overlay", presetId: "centered_spotlight",
    headlineFont: "bold geometric sans-serif", showsProduct: true, panelTone: "dark",
    scene: (s) => `A premium studio product photograph of ${s}, centred on a seamless backdrop with a soft floor reflection`,
    light: "one soft spotlight from above, gentle falloff into shadow",
    background: (a, b) => `deep ${a} backdrop with a faint ${b} glow behind the subject`,
  },
  warm_lifestyle: {
    id: "warm_lifestyle", label: "Warm lifestyle", layout: "card", presetId: "soft_serif",
    headlineFont: "warm soft serif", showsProduct: true, panelTone: "light",
    scene: (s) => `A natural close-up lifestyle photograph of ${s} in everyday use on a wooden table, shallow depth of field`,
    light: "warm window light with soft long shadows",
    background: (a, b) => `a cosy blurred interior in cream tones with small touches of ${a} and ${b}`,
  },
  bold_block: {
    id: "bold_block", label: "Colour block", layout: "panel", presetId: "sale_duotone",
    headlineFont: "ultra-heavy grotesk sans-serif", showsProduct: true, panelTone: "brand",
    scene: (s) => `A flat graphic poster featuring ${s} as a clean cut-out on top of large simple geometric shapes`,
    light: "flat even light with one crisp offset shadow",
    background: (a, b) => `two solid colour blocks, ${a} and ${b}, with a hard straight edge`,
  },
  editorial_magazine: {
    id: "editorial_magazine", label: "Editorial", layout: "panel", presetId: "soft_serif",
    headlineFont: "elegant high-contrast serif", showsProduct: true, panelTone: "light",
    scene: (s) => `An editorial magazine photograph of ${s}, placed off-centre with wide negative space, like a feature spread`,
    light: "diffused daylight, muted contrast",
    background: (a) => `a calm off-white wall with a single ${a} surface`,
  },
  street_energy: {
    id: "street_energy", label: "Street energy", layout: "panel", presetId: "poster_diagonal",
    headlineFont: "ultra-condensed heavy uppercase sans-serif", showsProduct: true, panelTone: "dark",
    scene: (s) => `A high-energy action photograph about ${s}, low camera angle, sense of movement`,
    light: "hard directional light, high contrast, slight motion blur",
    background: (a) => `a dark gritty urban setting with a bold ${a} colour cast`,
  },
  soft_pastel: {
    id: "soft_pastel", label: "Soft pastel", layout: "card", presetId: "centered_spotlight",
    headlineFont: "refined thin serif", showsProduct: true, panelTone: "light",
    scene: (s) => `A gentle product photograph of ${s} with one small natural prop`,
    light: "airy diffused daylight, very soft shadows",
    background: (a) => `a seamless pale pastel backdrop tinted lightly with ${a}`,
  },
  flat_lay: {
    id: "flat_lay", label: "Flat lay", layout: "panel", presetId: "dark_studio_glow",
    headlineFont: "clean modern sans-serif", showsProduct: true, panelTone: "light",
    scene: (s) => `A top-down flat-lay photograph arranging ${s} with a few related everyday objects in a tidy grid`,
    light: "bright even overhead light",
    background: (a) => `a matte textured surface in a light neutral with ${a} accents`,
  },
  type_poster: {
    id: "type_poster", label: "Type poster", layout: "panel", presetId: "sale_duotone",
    headlineFont: "huge ultra-heavy sans-serif filling the upper half", showsProduct: false, panelTone: "light",
    scene: () => `A typographic poster where the lettering is the hero, with a few simple abstract shapes and no photographs, no products and no people`,
    light: "flat colour, no photographic lighting",
    background: (a, b) => `a solid ${a} field with small ${b} geometric accents`,
  },
};

// Which styles suit which business. Order matters only for the seeded rotation.
const BY_KIND: Record<BusinessKind, string[]> = {
  food: ["warm_lifestyle", "flat_lay", "bold_block", "editorial_magazine"],
  fitness: ["street_energy", "bold_block", "studio_spotlight", "type_poster"],
  education: ["type_poster", "bold_block", "editorial_magazine"],
  fashion: ["editorial_magazine", "soft_pastel", "flat_lay", "bold_block"],
  software: ["type_poster", "studio_spotlight", "bold_block"],
  beauty: ["soft_pastel", "editorial_magazine", "studio_spotlight"],
  home: ["warm_lifestyle", "editorial_magazine", "soft_pastel", "flat_lay"],
  tech: ["studio_spotlight", "street_energy", "bold_block"],
  general: ["bold_block", "editorial_magazine", "studio_spotlight", "flat_lay"],
};

const KIND_WORDS: [BusinessKind, RegExp][] = [
  ["fitness", /\b(gym|fitness|workout|training|yoga|crossfit|sports?)\b/i],
  ["food", /\b(caf[eé]|coffee|bakery|restaurant|food|kitchen|tea|sweets?|tiffin)\b/i],
  ["education", /\b(coaching|tuition|classes|course|academy|school|institute|exam|jee|neet)\b/i],
  ["software", /\b(software|saas|app|platform|api|startup tool|dashboard|crm)\b/i],
  ["fashion", /\b(cloth(?:es|ing)?|fashion|boutique|apparel|saree|kurta|footwear|shoes?|jewell?ery)\b/i],
  ["beauty", /\b(skin ?care|beauty|salon|cosmetic|serum|spa)\b/i],
  ["home", /\b(home|furniture|decor|textile|bedsheet|mattress|furnishing)\b/i],
  ["tech", /\b(gaming|electronics|gadget|laptop|phone|headset|keyboard)\b/i],
];

const DNA_KIND: Record<string, BusinessKind> = {
  food_cafe: "food", sports_fitness: "fitness", education_services: "education", saas: "software",
  skincare_beauty: "beauty", home_textile: "home", tech_gaming: "tech", jewellery_luxury: "fashion",
};

// Confirmed Brand DNA category wins; otherwise keywords from the founder's own words.
export function businessKind(brand: Record<string, unknown>): BusinessKind {
  const dna = brand.visual_dna as { category?: { value?: string } } | undefined;
  const fromDna = dna?.category?.value ? DNA_KIND[dna.category.value] : undefined;
  if (fromDna) return fromDna;
  const text = `${brand.industry ?? ""} ${brand.product ?? ""} ${brand.brand_name ?? ""}`;
  return KIND_WORDS.find(([, re]) => re.test(text))?.[0] ?? "general";
}

export function stylesFor(kind: BusinessKind): AdStyle[] {
  return BY_KIND[kind].map((id) => AD_STYLES[id]);
}

// Seeded pick that never returns a style in `avoid` (the user's recent ones).
export function pickStyle(kind: BusinessKind, seed: string, avoid: string[] = []): AdStyle {
  const all = stylesFor(kind);
  const fresh = all.filter((s) => !avoid.includes(s.id));
  const pool = fresh.length ? fresh : all.filter((s) => s.id !== avoid[0]);
  return pool[(fnv1a(seed) >>> 3) % pool.length];
}
