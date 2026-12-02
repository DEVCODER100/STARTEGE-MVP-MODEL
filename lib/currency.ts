// Brand currency + locale-correct number formatting for offer fields (price, old price).
// Default is India: ₹ with Indian digit grouping (12,34,567 — lakh/crore).

export interface BrandCurrency {
  code: string; // ISO 4217
  symbol: string;
  locale: string; // Intl locale that gives the right digit grouping
}

const INR: BrandCurrency = { code: "INR", symbol: "₹", locale: "en-IN" };

const BY_COUNTRY: Record<string, BrandCurrency> = {
  india: INR,
  "united states": { code: "USD", symbol: "$", locale: "en-US" },
  usa: { code: "USD", symbol: "$", locale: "en-US" },
  us: { code: "USD", symbol: "$", locale: "en-US" },
  "united kingdom": { code: "GBP", symbol: "£", locale: "en-GB" },
  uk: { code: "GBP", symbol: "£", locale: "en-GB" },
  canada: { code: "CAD", symbol: "$", locale: "en-CA" },
  australia: { code: "AUD", symbol: "$", locale: "en-AU" },
  germany: { code: "EUR", symbol: "€", locale: "de-DE" },
  france: { code: "EUR", symbol: "€", locale: "fr-FR" },
  uae: { code: "AED", symbol: "AED", locale: "en-AE" },
  "united arab emirates": { code: "AED", symbol: "AED", locale: "en-AE" },
  singapore: { code: "SGD", symbol: "$", locale: "en-SG" },
};

// The brand's currency: explicit brand.currency (ISO code) wins, then country; default ₹.
export function currencyForBrand(brand: Record<string, unknown> | null | undefined): BrandCurrency {
  const explicit = String(brand?.currency ?? "").trim().toUpperCase();
  if (explicit) {
    const hit = Object.values(BY_COUNTRY).find((c) => c.code === explicit);
    if (hit) return hit;
  }
  const country = String(brand?.country ?? "").trim().toLowerCase();
  return BY_COUNTRY[country] ?? INR;
}

// A symbol/code the user typed on purpose ("$129", "Rs. 999", "€49", "USD 20") is respected.
const EXPLICIT_CURRENCY = /[$€£₹¥]|\b(?:rs\.?|inr|usd|eur|gbp|aed|sgd|cad|aud)\b/i;

// "12999" | 12999 | "₹12999" | "12,999.50" → "₹12,999" (Indian grouping for INR).
// Whole amounts show no decimals; amounts with paise/cents keep two.
export function formatPrice(input: string | number | undefined | null, currency: BrandCurrency): string | undefined {
  if (input === undefined || input === null) return undefined;
  const raw = String(input).trim();
  if (!raw) return undefined;
  if (typeof input === "string" && EXPLICIT_CURRENCY.test(raw)) {
    // Re-group the digits only when it's INR-style; otherwise leave the user's text as typed.
    return /₹|\brs\.?|\binr\b/i.test(raw) ? formatNumeric(raw, INR) ?? raw : raw;
  }
  return formatNumeric(raw, currency) ?? raw;
}

function formatNumeric(raw: string, currency: BrandCurrency): string | undefined {
  const num = parseFloat(raw.replace(/[^0-9.]/g, ""));
  if (!isFinite(num)) return undefined;
  const whole = Math.abs(num - Math.round(num)) < 0.005;
  const body = new Intl.NumberFormat(currency.locale, {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(num);
  return `${currency.symbol}${currency.symbol.length > 1 ? " " : ""}${body}`;
}
