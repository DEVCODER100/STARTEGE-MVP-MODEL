import { pageMeta } from "@/lib/site";
import { MarketingNav, MarketingFooter } from "@/components/marketing/Chrome";
import { Label } from "@/components/ui/primitives";

const compare = [
  ["Text generations", "10 / day", "To be decided"],
  ["Generated visuals", "20 / day, shared daily total applies", "150 / month"],
  ["Brand profiles", "1", "3"],
  ["Campaign history", "Latest 30", "Longer history"],
  ["Export resolution", "Standard", "High-res"],
  ["Support", "Community", "Priority"],
];

const faqs = [
  ["What counts toward the image limit?", "Each image made or re-rendered, including after a text edit in chat, counts once. A failed generation is not counted."],
  ["Does it cost anything?", "No. The beta is free and has daily usage limits."],
  ["Can I buy Pro now?", "No. Pro is planned. We take no payments yet."],
  ["Is my brand data private?", "Your brand memory is yours. We don't sell it. To create your ads we send what you enter to our AI and hosting providers, listed in the privacy policy."],
];

export const metadata = pageMeta("/pricing", "Pricing | Stratège", "Stratège is free during private beta. See today's limits and the paid plans we are planning.");

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-paper">
      <MarketingNav />
      <main id="main">
      <section className="mx-auto max-w-5xl px-5 py-14 sm:px-8">
        <div className="text-center">
          <Label>Pricing</Label>
          <h1 className="mt-2 font-display text-4xl leading-tight text-ink sm:text-5xl">
            Free while in beta.
          </h1>
          <p className="mx-auto mt-3 max-w-md text-muted">
            Everything open today is free, within daily limits. The Pro plan is planned and cannot be bought yet.
          </p>
        </div>

        {/* Compare */}
        <div className="mt-14">
          <h2 className="font-display text-2xl text-ink">Compare in detail</h2>
          <div className="mt-4 overflow-x-auto rounded-card border border-rule">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-canvas text-left">
                  <th className="px-2.5 py-3 sm:px-4 font-medium text-muted">Feature</th>
                  <th className="px-2.5 py-3 sm:px-4 font-medium text-ink">Beta</th>
                  <th className="px-2.5 py-3 sm:px-4 font-medium text-ink">Pro (planned, ₹1,499 / month)</th>
                </tr>
              </thead>
              <tbody>
                {compare.map(([f, a, b], i) => (
                  <tr key={f} className={i % 2 ? "bg-white" : "bg-paper/40"}>
                    <td className="border-t border-rule px-2.5 py-3 sm:px-4 text-ink">{f}</td>
                    <td className="border-t border-rule px-2.5 py-3 sm:px-4 text-muted">{a}</td>
                    <td className="border-t border-rule px-2.5 py-3 sm:px-4 text-strategy-deep">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* FAQ */}
        <div className="mt-14">
          <h2 className="font-display text-2xl text-ink">Questions, answered plainly</h2>
          <div className="mt-4 divide-y divide-rule rounded-card border border-rule bg-white">
            {faqs.map(([q, a]) => (
              <details key={q} className="group p-4">
                <summary className="tap !flex cursor-pointer items-center justify-between font-medium text-ink">
                  {q}
                  <svg className="text-muted group-open:rotate-45" width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
