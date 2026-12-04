import { MarketingFooter, MarketingNav } from "@/components/marketing/Chrome";

export type Section = [heading: string, paragraphs: string[]];

/** Policy layout. Anything in [TO CONFIRM: …] still needs the business owner. */
export function LegalPage({ title, sections }: { title: string; sections: Section[] }) {
  return (
    <div className="site-theme min-h-screen bg-paper">
      <MarketingNav />
      <main id="main" className="mx-auto max-w-2xl px-5 py-14 sm:px-8">
        <h1 className="font-display text-4xl text-ink">{title}</h1>
        <p className="mt-4 rounded-card border border-ink p-3 text-sm font-medium">
          DRAFT. Not yet reviewed by a lawyer and not in force. Items marked TO CONFIRM are still open.
        </p>
        {sections.map(([heading, paragraphs]) => (
          <section key={heading} className="mt-8">
            <h2 className="font-display text-xl text-ink">{heading}</h2>
            {paragraphs.map((p) => (
              <p key={p} className="mt-3 leading-relaxed text-muted">{p}</p>
            ))}
          </section>
        ))}
      </main>
      <MarketingFooter />
    </div>
  );
}
