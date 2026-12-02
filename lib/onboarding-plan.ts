// Step 7 "short plan": composed from the founder's own answers — no model, nothing
// invented. Pure (client-safe).
import { businessKind } from "./ad-styles";
import type { Goal, Offer } from "./ad-brief-v3";

export interface Plan {
  audience: string;
  message: string;
  channel: string;
  details: string[];
}

const CHANNEL: Record<string, string> = {
  food: "Instagram", fashion: "Instagram", beauty: "Instagram", home: "Instagram", fitness: "Instagram",
  education: "WhatsApp", software: "LinkedIn", tech: "Instagram", general: "Instagram",
};
const GOAL_LINE: Record<Goal, string> = {
  sales: "Get people to buy", launch: "Announce what's new", enquiries: "Start conversations", followers: "Grow your following",
};

export function buildPlan(
  facts: { name: string; product: string; customer: string; location: string },
  goal: Goal,
  offer: Offer
): Plan {
  const channel = CHANNEL[businessKind({ product: facts.product, brand_name: facts.name })] ?? "Instagram";
  const audience =
    facts.customer || `People looking for ${facts.product || "what you sell"}${facts.location ? ` in ${facts.location}` : ""}`;
  const offerLine = [offer.price, offer.discount, offer.date].filter(Boolean).join(" · ");
  return {
    audience,
    message: offerLine ? `${GOAL_LINE[goal]}: ${offerLine}` : GOAL_LINE[goal],
    channel,
    details: [
      "One image with a short headline and one button.",
      `Post it on ${channel} and reply to comments and messages the same day.`,
      offerLine ? "Say when the offer ends, exactly as shown on the ad." : "Add an offer later if you want a reason to act now.",
    ],
  };
}
