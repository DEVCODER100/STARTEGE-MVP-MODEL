// Brand DNA types + constants. Pure data (no imports) — safe to use from client components.
// DNA is stored on brand_profiles.visual_dna (jsonb) and EXTENDS the existing profile;
// the legacy columns (brand_colors, industry, content_style…) stay the source of truth for
// the rest of the app and are written alongside it.

export type DnaSource = "logo" | "website" | "render" | "photo" | "reference" | "chip" | "assumed" | "user";
export type DnaConfidence = "high" | "medium" | "low";

export interface DnaField<T> {
  value: T;
  source: DnaSource;
  confidence: DnaConfidence;
  derived?: boolean; // computed from another field (e.g. accent lightened from primary)
}

export type Category =
  | "tech_gaming" | "sports_fitness" | "food_cafe" | "skincare_beauty" | "jewellery_luxury"
  | "home_textile" | "vehicles_outdoor" | "education_services" | "saas" | "general";

export type Vibe = "bold" | "calm" | "premium" | "playful" | "warm" | "minimal";
export type ImageryStyle = "studio" | "lifestyle" | "flat-lay" | "illustration";
export type LightOrDark = "light" | "dark";
export type FontStyleClass =
  | "condensed-heavy" | "extended-tech" | "geometric-sans" | "humanist-sans" | "rounded"
  | "serif-elegant" | "serif-soft" | "slab" | "stencil";

export interface VisualDna {
  version: 1;
  palette: {
    primary: DnaField<string>;
    secondary: DnaField<string>;
    accent: DnaField<string>;
    neutral: DnaField<string>;
    monochrome: boolean; // black/white brand with an optional single accent
  };
  light_or_dark: DnaField<LightOrDark>;
  headline_font_style: DnaField<FontStyleClass | null> & { css_fonts: string[] };
  imagery_style: DnaField<ImageryStyle | null>;
  vibe: DnaField<Vibe | null>;
  category: DnaField<Category | null> & { needs_confirm: boolean };
  logo_url: DnaField<string | null>;
  images: { url: string; role: "hero" | "product" | "lifestyle" | "og" }[];
  warnings: string[];
  confirmed_at?: string | null;
}

export const CATEGORIES: Category[] = [
  "tech_gaming", "sports_fitness", "food_cafe", "skincare_beauty", "jewellery_luxury",
  "home_textile", "vehicles_outdoor", "education_services", "saas", "general",
];
export const CATEGORY_LABELS: Record<Category, string> = {
  tech_gaming: "Tech / gaming",
  sports_fitness: "Sports / fitness",
  food_cafe: "Food / coffee / cafe",
  skincare_beauty: "Skincare / beauty",
  jewellery_luxury: "Jewellery / luxury",
  home_textile: "Home / textile / sleep",
  vehicles_outdoor: "Vehicles / outdoor",
  education_services: "Education / services",
  saas: "Software (SaaS)",
  general: "Something else",
};
export const VIBES: Vibe[] = ["bold", "calm", "premium", "playful", "warm", "minimal"];
export const IMAGERY_STYLES: ImageryStyle[] = ["studio", "lifestyle", "flat-lay", "illustration"];
export const IMAGERY_LABELS: Record<ImageryStyle, string> = {
  studio: "Studio product shots",
  lifestyle: "Lifestyle scenes",
  "flat-lay": "Flat-lay",
  illustration: "Illustration / graphic",
};
export const FONT_STYLES: FontStyleClass[] = [
  "condensed-heavy", "extended-tech", "geometric-sans", "humanist-sans", "rounded",
  "serif-elegant", "serif-soft", "slab", "stencil",
];
export const FONT_STYLE_LABELS: Record<FontStyleClass, string> = {
  "condensed-heavy": "Heavy condensed",
  "extended-tech": "Tech / extended",
  "geometric-sans": "Geometric sans",
  "humanist-sans": "Clean sans",
  rounded: "Rounded",
  "serif-elegant": "Elegant serif",
  "serif-soft": "Soft serif",
  slab: "Slab",
  stencil: "Stencil",
};

// "Assumed" defaults used ONLY when nothing better exists (chips path, blocked sites with no
// upload). Every value taken from here is tagged source:"assumed", confidence:"low".
export const CATEGORY_DEFAULTS: Record<Category, { lod: LightOrDark; primary: string; accent: string; neutral: string; font: FontStyleClass; imagery: ImageryStyle }> = {
  tech_gaming: { lod: "dark", primary: "#00C2FF", accent: "#7CFF6B", neutral: "#0B0F14", font: "extended-tech", imagery: "studio" },
  sports_fitness: { lod: "dark", primary: "#FF4D1A", accent: "#FFD400", neutral: "#111111", font: "condensed-heavy", imagery: "lifestyle" },
  food_cafe: { lod: "light", primary: "#B5651D", accent: "#E9A23B", neutral: "#FFF4E5", font: "serif-soft", imagery: "lifestyle" },
  skincare_beauty: { lod: "light", primary: "#C98B8B", accent: "#8AA38B", neutral: "#FFF7F5", font: "serif-elegant", imagery: "studio" },
  jewellery_luxury: { lod: "dark", primary: "#D4AF37", accent: "#8C1C3A", neutral: "#0B0B0B", font: "serif-elegant", imagery: "studio" },
  home_textile: { lod: "light", primary: "#A67B5B", accent: "#6B8F71", neutral: "#F6F1EA", font: "serif-soft", imagery: "lifestyle" },
  vehicles_outdoor: { lod: "dark", primary: "#C8572B", accent: "#D9B44A", neutral: "#1F1A14", font: "stencil", imagery: "lifestyle" },
  education_services: { lod: "light", primary: "#4F46E5", accent: "#FFB800", neutral: "#FFFFFF", font: "geometric-sans", imagery: "illustration" },
  saas: { lod: "light", primary: "#2563EB", accent: "#10B981", neutral: "#F8FAFC", font: "humanist-sans", imagery: "illustration" },
  general: { lod: "light", primary: "#111111", accent: "#E8793B", neutral: "#FFFFFF", font: "humanist-sans", imagery: "studio" },
};

// Chips the founder can answer in two taps when there is no usable site.
export interface DnaChips {
  look?: LightOrDark;
  vibe?: Vibe;
  imagery?: ImageryStyle;
  category?: Category;
}

export type ExtractOutcome =
  | "ok" // static HTML was readable
  | "js_rendered" // HTML was an empty JS shell; read via headless browser
  | "blocked" // 401/403/429/robots — NOT bypassed; ask for logo / screenshot / chips
  | "empty" // 200 but nothing readable and no renderer available
  | "error";

// What the UI should offer the founder when the site could not be read.
export type RescueOption = "logo" | "screenshot" | "chips";

export function tag<T>(value: T, source: DnaSource, confidence: DnaConfidence, derived = false): DnaField<T> {
  return derived ? { value, source, confidence, derived } : { value, source, confidence };
}
