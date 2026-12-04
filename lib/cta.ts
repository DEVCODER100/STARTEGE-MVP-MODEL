// The button rule, shared by every copy writer: no button unless the user asked for an action.

export const CTA_RULE =
  "Do not ask what action viewers should take. Return cta: null unless the user's request clearly asks people to do something (buy, book, sign up, visit, contact). Never invent offers, availability or product claims.";

const ASKS =
  /\b(buy|buying|purchase|order|pre-?order|book|booking|bookings|reserve|sign(?:ing)?[ -]?up|register|subscribe|join|enrol+|download|visit|come (?:in|to|visit)|contact|call (?:us|me|now)|message|dm|whatsapp|enquire|inquire|shop (?:now|online|today|with|at))\b/i;

export const asksForAction = (request: string): boolean => ASKS.test(request);

/** Button text, or null. A model-written button survives only if the request asks for an action. */
export function resolveCta(request: string, written: unknown, max = 24): string | null {
  const text = typeof written === "string" ? written.trim().replace(/^["']|["']$/g, "").slice(0, max) : "";
  if (!text || /^(null|none)$/i.test(text)) return null;
  return asksForAction(request) ? text : null;
}
