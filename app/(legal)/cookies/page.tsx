import { LegalPage, type Section } from "@/components/legal/LegalPage";
import { pageMeta } from "@/lib/site";

// Noindex and left out of the sitemap while this is a draft.
export const metadata = pageMeta("/cookies", "Cookie policy (draft) | Stratège", "Draft: the cookies and browser storage Stratège uses and how to change your choice.", false);

const sections: Section[] = [
  ["Essential", ["Sign-in cookies (names beginning authjs, with a __Secure- or __Host- prefix on the live site) keep you signed in and protect forms. Cloudflare Turnstile may set what it needs to check you are human, when switched on."]],
  ["Saved in your browser for features", ["Your onboarding progress, a link you typed on the home page, whether you have seen the tour, and your cookie choice."]],
  ["Analytics, only if you accept", ["PostHog (names beginning ph_) and Google Analytics (names beginning _ga) tell us which pages and features are used. Nothing is loaded or set before you accept."]],
  ["Changing your choice", ["Use Cookie settings at the foot of public pages. Rejecting removes the analytics cookies and stops analytics. You can also clear cookies in your browser."]]
];

export default function Page() {
  return <LegalPage title="Cookie policy" sections={sections} />;
}
