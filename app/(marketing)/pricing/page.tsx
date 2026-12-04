import { pageMeta } from "@/lib/site";
import { MarketingNav, MarketingFooter } from "@/components/marketing/Chrome";
import { CreateAdButton } from "@/components/marketing/CreateAdButton";

const limits = [
  ["Text generations", "10 a day"],
  ["Generated images", "20 a day, and a shared daily total also applies"],
  ["Brand profiles", "1"],
  ["Campaign history", "Latest 30"],
  ["Export resolution", "Standard"],
];

const faqs = [
  ["What counts toward the image limit?", "Each image made or re-rendered, including after a text edit in chat, counts once. A failed generation is not counted."],
  ["Does it cost anything?", "No. The beta is free and has daily usage limits."],
  ["Do you take payments?", "No. We take no payments yet."],
  ["Is my brand data private?", "Your brand memory is yours. We don't sell it. To create your ads we send what you enter to our AI and hosting providers, listed in the privacy policy."],
];

export const metadata = pageMeta("/pricing", "Pricing | Stratège", "Stratège is free during private beta. See today's usage limits.");

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-white">
      <MarketingNav />
      <main id="main" className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
        <h1 className="text-3xl leading-tight sm:text-4xl">Pricing</h1>
        <p className="mt-3 max-w-lg text-muted">Stratège is free during private beta, within daily limits.</p>

        <h2 className="mt-10 text-2xl">Beta limits</h2>
        <dl className="mt-4 max-w-2xl divide-y divide-rule border-y border-rule">
          {limits.map(([term, value]) => (
            <div key={term} className="grid grid-cols-2 gap-4 py-3">
              <dt>{term}</dt>
              <dd className="text-muted">{value}</dd>
            </div>
          ))}
        </dl>

        <h2 className="mt-10 text-2xl">Questions</h2>
        <dl className="mt-4 max-w-2xl space-y-5">
          {faqs.map(([q, a]) => (
            <div key={q}>
              <dt className="font-semibold">{q}</dt>
              <dd className="mt-1 leading-relaxed text-muted">{a}</dd>
            </div>
          ))}
        </dl>
        <CreateAdButton className="mt-8" />
      </main>
      <MarketingFooter />
    </div>
  );
}
