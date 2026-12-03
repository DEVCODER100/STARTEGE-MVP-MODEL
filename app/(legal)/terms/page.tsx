import { LegalPage, type Section } from "@/components/legal/LegalPage";
import { pageMeta } from "@/lib/site";

// Noindex and left out of the sitemap while this is a draft.
export const metadata = pageMeta("/terms", "Terms of use (draft) | Stratège", "Draft: the rules for using Stratège, ownership of content and your responsibilities.", false);

const sections: Section[] = [
  ["The service", ["Stratège creates marketing plans, text and images using AI. It is in free private beta, may change or stop, and has daily usage limits. Provider: [TO CONFIRM: legal name and address]."]],
  ["Your account", ["Give accurate details, keep your password private and tell us if someone else uses your account. [TO CONFIRM: minimum age]."]],
  ["AI-generated content", ["Output is created by AI. It can be wrong, misspelled, similar to content made for others, or unsuitable. Check everything before you publish it."]],
  ["Ownership", ["You keep your rights in what you upload and let us use it only to run the service for you. As between you and us, you may use the content created for you, including commercially, subject to the terms of the AI providers and the rights of others. AI output may not qualify for copyright and is not guaranteed to be unique. [TO CONFIRM: check provider output terms]."]],
  ["Your responsibility for ads", ["You are responsible for what you publish, including every price, offer, discount, health, performance or comparison claim. You must be able to prove them and follow the Consumer Protection Act, 2019, rules on misleading advertisements, the ASCI code, laws for your sector and each platform’s rules.", "Upload only material you have the right to use. Get permission before using anyone’s photo, name, review or brand."]],
  ["Not allowed", ["Unlawful, deceptive, hateful or infringing content; fake reviews or testimonials; impersonation; attempts to break, overload or scrape the service."]],
  ["Ending use", ["You can delete your account at any time. We may suspend accounts that break these terms."]],
  ["Liability and law", ["The service is provided as is during beta. [TO CONFIRM: liability limit, governing law and courts of which city]. Contact: [TO CONFIRM: email]."]]
];

export default function Page() {
  return <LegalPage title="Terms of use" sections={sections} />;
}
