import { LegalPage, type Section } from "@/components/legal/LegalPage";
import { pageMeta } from "@/lib/site";

// Noindex and left out of the sitemap while this is a draft.
export const metadata = pageMeta("/refunds", "Refund and cancellation policy (draft) | Stratège", "Draft: refunds and cancellation while Stratège is in free beta.", false);

const sections: Section[] = [
  ["Today", ["Stratège is free during private beta. We take no payments, so there is nothing to refund. You can stop using it or delete your account at any time."]],
  ["Before paid plans open", ["We will publish the price, taxes, renewal, cancellation and refund terms before asking for any payment.", "[TO CONFIRM: refund window, treatment of unused credits, failed or duplicate payments, how to cancel, refund timeline, GST, and support email]."]]
];

export default function Page() {
  return <LegalPage title="Refund and cancellation policy" sections={sections} />;
}
