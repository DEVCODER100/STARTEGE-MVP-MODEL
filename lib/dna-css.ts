import type { FontStyleClass } from "./dna-types";
import { parseColor, toHex, isVivid, isNeutral, brightness, clusterColors, type WeightedColor, type RGB } from "./dna-color";

// ─────────────────────────────────────────────────────────────────────────────
// CSS → brand colours + fonts, with two protections the first scraper lacked:
//   1. third-party widget / framework rules and variables are IGNORED
//      (e.g. Minimalist's `--wizzy-primary` search-widget blue, Razer's
//      storefront framework `--cx-color-primary`, cookie-consent banners);
//   2. colours are weighted by WHERE they are used (buttons, header, hero, links)
//      instead of by raw frequency.
// ─────────────────────────────────────────────────────────────────────────────

const WIDGET =
  /(wizzy|klaviyo|hotjar|intercom|zendesk|drift|hubspot|onetrust|ot-sdk|truste|cookie|consent|cc-window|gdpr|swiper|slick-|owl-|fancybox|mfp-|tippy|flatpickr|pushowl|webengage|moengage|freshchat|crisp-|tawk|trustpilot|judgeme|jdgm|yotpo|loox|stamped|smile-|sweettooth|gorgias|recart|privy|justuno|wheelio|searchanise|vitals-|tidio|fb-|facebook|twitter|youtube|google|recaptcha|grecaptcha|sr-|cart-drawer-widget|spurit|rivo|growave)/i;
const FRAMEWORK_VAR = /^--(cx|f|bs|tw|mdc|mat|ion|chakra|ant|el|v|p-|swiper|wp|rc)-/i;
const BRAND_VAR = /(primary|brand|accent|theme|cta|main|secondary|highlight)/i;

interface Ctx { weight: number; bg: boolean }

function selectorContext(sel: string): Ctx {
  const s = sel.toLowerCase();
  if (/(^|[\s>,.#:\[])(button|btn|cta|primary|submit|add-to-cart|buy)/.test(s)) return { weight: 5, bg: true };
  if (/(header|navbar|nav\b|masthead|topbar|announcement|promo|banner)/.test(s)) return { weight: 3, bg: true };
  if (/(hero|jumbotron|cover)/.test(s)) return { weight: 3, bg: true };
  if (/(logo|brand)/.test(s)) return { weight: 3, bg: false };
  if (/(^|[\s,])h[1-3]\b/.test(s)) return { weight: 2, bg: false };
  if (/(^|[\s,])a(:|\b)/.test(s)) return { weight: 0.5, bg: false }; // link colours are often generic UI blue
  if (/footer/.test(s)) return { weight: 1, bg: true };
  if (/^(html|body|:root)\b/.test(s.trim())) return { weight: 2, bg: true };
  return { weight: 0.4, bg: true };
}

export interface CssResult {
  vivid: WeightedColor[];
  neutrals: WeightedColor[];
  bodyBg: string | null;
  bodyText: string | null;
  brandVars: { name: string; hex: string }[];
  primaryTokens: string[]; // `--primary` / `--primary-color` / `--brand-color` … : the site's own declared brand colour
  ignoredVars: string[]; // for transparency in the report
  headingFonts: string[];
  bodyFonts: string[];
  fontFaces: string[];
}

function firstFamily(v: string): string | null {
  const f = v.split(",")[0]?.replace(/["']/g, "").replace(/!important/i, "").trim();
  if (!f || /^(inherit|initial|unset|sans-serif|serif|system-ui|monospace|-apple-system|blinkmacsystemfont|var\()/i.test(f) || f.length > 40) return null;
  return f;
}

export function analyzeCss(cssRaw: string): CssResult {
  const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, "");
  const vividMap = new Map<string, WeightedColor>();
  const neutralMap = new Map<string, WeightedColor>();
  const brandVars: { name: string; hex: string }[] = [];
  const primaryTokens: string[] = [];
  const ignoredVars: string[] = [];
  const headingFonts: string[] = [], bodyFonts: string[] = [], fontFaces: string[] = [];
  let bodyBg: string | null = null, bodyText: string | null = null;

  const add = (c: RGB, w: number, tag: string) => {
    const hex = toHex(c);
    const map = isVivid(c) ? vividMap : neutralMap;
    const e = map.get(hex) ?? { hex, weight: 0, sources: [tag] };
    e.weight += w;
    map.set(hex, e);
  };

  for (const m of Array.from(css.matchAll(/@font-face\s*\{([^{}]*)\}/gi))) {
    const f = m[1].match(/font-family\s*:\s*([^;]+)/i)?.[1];
    const n = f && firstFamily(f);
    if (n) fontFaces.push(n);
  }

  const ruleRe = /([^{}@][^{}]*)\{([^{}]*)\}/g;
  for (const m of Array.from(css.matchAll(ruleRe))) {
    const selector = m[1].trim();
    const body = m[2];
    if (!selector || selector.startsWith("@")) continue;
    const widget = WIDGET.test(selector);
    const ctx = selectorContext(selector);

    for (const d of Array.from(body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g))) {
      const name = d[1];
      const c = parseColor(d[2]);
      if (!c) continue;
      if (WIDGET.test(name) || FRAMEWORK_VAR.test(name) || widget) {
        if (BRAND_VAR.test(name)) ignoredVars.push(`${name}: ${toHex(c)}`);
        continue;
      }
      if (BRAND_VAR.test(name) && !isNeutral(c)) {
        brandVars.push({ name, hex: toHex(c) });
        const isShade = /-\d{2,3}$/.test(name); // --primary-color-300 etc. are tints of the real token
        const isToken = /^--(color-)?(primary|brand|main)(-color)?$/i.test(name) || /^--(brand|primary)-(color|colour)$/i.test(name);
        if (isToken) { primaryTokens.push(toHex(c)); add(c, 30, "css-var"); }
        else if (!isShade) add(c, 6, "css-var");
      }
    }
    if (widget) continue;

    for (const decl of body.split(";")) {
      const idx = decl.indexOf(":");
      if (idx < 0) continue;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl.slice(idx + 1).trim();
      if (!/^(background(-color)?|color|border(-[a-z]+)?-color|fill|stroke)$/.test(prop)) continue;
      const c = parseColor(val.match(/(#[0-9a-f]{3,6}|rgba?\([^)]*\))/i)?.[1] ?? val);
      if (!c) continue;
      const pw = prop.startsWith("background") ? 1 : prop === "color" ? 0.8 : prop === "fill" ? 0.7 : 0.5;
      const w = ctx.weight * pw;
      if (/^(html|body|:root)/i.test(selector) && prop.startsWith("background")) bodyBg = bodyBg ?? toHex(c);
      if (/^(html|body|:root)/i.test(selector) && prop === "color") bodyText = bodyText ?? toHex(c);
      add(c, w, "css");
    }

    const ff = body.match(/font-family\s*:\s*([^;]+)/i)?.[1];
    const fam = ff && firstFamily(ff);
    if (fam) {
      if (/(^|[\s,])(h[1-3]|\.hero|\.heading|\.title|\.display)/i.test(selector)) headingFonts.push(fam);
      else if (/^(html|body|:root)\b|\.body|\bp\b/i.test(selector.trim()) || selector.trim() === "*") bodyFonts.push(fam);
      else bodyFonts.push(fam);
    }
  }

  const uniq = (a: string[]) => Array.from(new Set(a));
  return {
    vivid: clusterColors(Array.from(vividMap.values()), 12).slice(0, 8),
    neutrals: clusterColors(Array.from(neutralMap.values()), 8).slice(0, 4),
    bodyBg,
    bodyText,
    brandVars: brandVars.slice(0, 8),
    primaryTokens,
    ignoredVars: ignoredVars.slice(0, 8),
    headingFonts: uniq(headingFonts).slice(0, 4),
    bodyFonts: uniq(bodyFonts).slice(0, 4),
    fontFaces: uniq(fontFaces).slice(0, 8),
  };
}

// ── font name → style class ──────────────────────────────────────────────────
const FONT_TABLE: [RegExp, FontStyleClass][] = [
  [/stencil/i, "stencil"],
  [/(cond|narrow|compress|bebas|oswald|anton|league gothic|knockout|futura nd|impact|fjalla|pathway extreme|big shoulders)/i, "condensed-heavy"],
  [/(orbitron|rajdhani|exo\b|audiowide|michroma|razer|saira|eurostile|ethnocentric|syncopate|space grotesk|share tech)/i, "extended-tech"],
  [/(slab|rockwell|bitter|zilla|arvo|clarendon|courier)/i, "slab"],
  [/(moret|fraunces|recoleta|young serif|cooper|gambetta|source serif|bree)/i, "serif-soft"],
  [/(playfair|didot|bodoni|cormorant|garamond|baskerville|dm serif|libre|noto serif|merriweather|lora|georgia|times|cinzel|tiempos|canela|serif)/i, "serif-elegant"],
  [/(nunito|quicksand|varela|baloo|comfortaa|fredoka|rubik|dosis|mulish|sofia)/i, "rounded"],
  [/(poppins|montserrat|futura|avenir|proxima|gotham|circular|dm sans|outfit|manrope|sf pro|urbanist|lexend|jost|raleway|nexa|metropolis|plus jakarta)/i, "geometric-sans"],
  [/(inter\b|helvetica|arial|roboto|open sans|source sans|lato|noto sans|segoe|myriad|work sans|ibm plex|pt sans|karla|hind|barlow|public sans|sf mono)/i, "humanist-sans"],
];

export function classifyFont(name: string): FontStyleClass | null {
  for (const [re, cls] of FONT_TABLE) if (re.test(name)) return cls;
  return null;
}

export { brightness };
