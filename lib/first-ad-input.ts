// Rules for the first-ad flow, shared by the browser and the server. Pure, no I/O.
import { ctaFor, type Goal, type Offer } from "./ad-brief-v3";
import { businessKind } from "./ad-styles";
import { currencyForBrand, formatPrice } from "./currency";

// ── thin or meaningless input ────────────────────────────────────────────────
const MASH = /asdf|sdfg|dfgh|fghj|ghjk|hjkl|jkl;?$|qwer|wert|zxcv|xcvb|(.)\1{3,}/i;
// Words that say nothing about WHAT is sold.
const FILLER = new Set(
  "a an and the of in on at for to we i my our is are am it this that with from your you they sell sells selling make makes do does have has business shop store company brand product products service services thing things stuff item items good great nice best new some many all kind everything anything something test testing hello hi hey abc xyz".split(" ")
);

// Built at runtime: the TypeScript target predates the "u" regex flag.
const WORDS_RE = new RegExp("[\\p{L}\\p{M}\\p{N}']+", "gu");
const ONLY_DIGITS = new RegExp("^\\p{N}+$", "u");
const LETTER = new RegExp("\\p{L}", "u");
const LETTER_OR_DIGIT = new RegExp("[\\p{L}\\p{N}]", "u");
const tokens = (s: string) => s.toLowerCase().match(WORDS_RE) ?? [];

function isWord(w: string): boolean {
  if (ONLY_DIGITS.test(w)) return false;
  if (!/^[a-z0-9']+$/.test(w)) return LETTER.test(w); // Hindi and other scripts
  if (w.length < 2 || MASH.test(w)) return false;
  return /[aeiouy]/.test(w) && !/[^aeiouy0-9']{5,}/.test(w);
}
const saysSomething = (s: string) => tokens(s).some((w) => isWord(w) && !FILLER.has(w));

/** What is missing from the two-line description, or null when it is enough. */
export function descriptionProblem(text: string): string | null {
  const all = tokens(text);
  const real = all.filter(isWord);
  if (!all.length || real.length / all.length < 0.6) return "We couldn't make sense of that. What do you sell?";
  if (!saysSomething(text)) return "What exactly do you sell? Name the product or service.";
  if (all.length < 3) return "Tell us a little more: what you sell, and who it's for or where you are.";
  return null;
}

export function linkProblem(url: string): string | null {
  return /^(https?:\/\/)?[^\s/.]+(\.[^\s/.]+)*\.[a-z]{2,}(\/\S*)?$/i.test(url.trim())
    ? null
    : "That doesn't look like a website link. Try something like yourbusiness.com.";
}

export function nameProblem(name: string): string | null {
  const n = name.trim();
  if (!n) return "Add your business name.";
  if (n.length < 2 || !LETTER_OR_DIGIT.test(n) || MASH.test(n)) return "That name doesn't look right. What is your business called?";
  return null;
}

export function productProblem(product: string, name = ""): string | null {
  const p = product.trim();
  if (!p) return "Add what you sell.";
  const squash = (v: string) => v.toLowerCase().replace(/\s+/g, "");
  if (squash(p) === squash(name)) return "That's just the business name. What do you sell?";
  return saysSomething(p) ? null : "What exactly do you sell? For example: cold coffee and croissants.";
}

// ── goal and button ──────────────────────────────────────────────────────────
const LAUNCH = /\b(launch(?:ing|ed)?|introducing|now open|just opened|opening soon|coming soon|new arrivals?)\b/i;
const ENQUIRE = /\b(coaching|tuition|classes|consult\w*|agency|clinic|doctor|repairs?|interiors?|real estate|photograph\w*|salon|spa|appointments?|bookings?|services?|studio|gym|institute|academy)\b/i;

export function inferGoal(...facts: (string | undefined)[]): Goal {
  const text = facts.filter(Boolean).join(" ");
  if (LAUNCH.test(text)) return "launch";
  return ENQUIRE.test(text) ? "enquiries" : "sales";
}

/** Every first ad gets a button; the founder can change or remove it. */
export function ctaForGoal(goal: Goal, product: string, name = ""): string {
  const kind = businessKind({ product, brand_name: name });
  return ctaFor(goal, kind) ?? (kind === "food" ? "Try it now" : "See what's new");
}

// ── offers ───────────────────────────────────────────────────────────────────
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
const DAY = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tonight|tomorrow|this weekend|this week|this month)";
const DATE = new RegExp(`^(?:(?:till|until|from|on|ends|starts|by)\\s+)?(?:(?:[1-9]|[12]\\d|3[01])\\s+${MONTH}|${MONTH}\\s+(?:[1-9]|[12]\\d|3[01])|${DAY})$`, "i");

export type OfferErrors = Partial<Record<"price" | "discount" | "date", string>>;

/** Typed text → what gets printed. Anything unclear is rejected, never printed. */
export function formatOffer(raw: Offer): { offer: Offer; errors: OfferErrors } {
  const offer: Offer = {};
  const errors: OfferErrors = {};

  const price = raw.price?.trim();
  if (price) {
    const m = price.match(/^(₹|rs\.?|inr|\$|€|£)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\/-)?$/i);
    const amount = m ? Number(m[2].replace(/,/g, "")) : 0;
    if (!m || !(amount > 0) || amount >= 1e7) errors.price = "Enter the price as a number, like 199.";
    else offer.price = formatPrice(/^[$€£]/.test(price) ? price : String(amount), currencyForBrand(null));
  }

  const discount = raw.discount?.trim();
  if (discount) {
    const m = discount.match(/^(\d{1,3})\s*%?\s*(?:off)?$/i);
    const n = m ? Number(m[1]) : 0;
    if (n < 1 || n > 99) errors.discount = "Enter a discount from 1 to 99, like 30.";
    else offer.discount = `${n}% off`;
  }

  const date = raw.date?.replace(/\s+/g, " ").trim();
  if (date) {
    if (!DATE.test(date)) errors.date = "Pick a date, or write something like “Till Sunday”.";
    else offer.date = date.charAt(0).toUpperCase() + date.slice(1);
  }
  return { offer, errors };
}

/** "2026-01-05" from the date picker → "Till 5 Jan". "" if it isn't a date. */
export function dateLabel(iso: string, word: "Till" | "From" | "On"): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  return `${word} ${d.getUTCDate()} ${month}`;
}

// ── saved progress ───────────────────────────────────────────────────────────
export type Step = "business" | "confirm" | "ad";
/** Progress saved by the older six-step flow resumes on the nearest new step. */
export function restoreStep(step: unknown): Step {
  if (step === "ad" || step === "confirm" || step === "business") return step;
  return step === "goal" || step === "offer" || step === "plan" ? "confirm" : "business";
}
