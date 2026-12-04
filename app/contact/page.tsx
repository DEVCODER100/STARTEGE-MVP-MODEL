import { MarketingFooter, MarketingNav } from "@/components/marketing/Chrome";
import { ContactEmail } from "@/components/marketing/ContactEmail";
import { pageMeta } from "@/lib/site";

export const metadata = pageMeta("/contact", "Contact Stratège", "Email the Stratège team a question about the product, your account or your data.");

// ContactForm.tsx is kept for later: show it again once lib/contact.ts can deliver messages.
export default function ContactPage() {
  return (
    <div className="site-theme min-h-screen bg-paper">
      <MarketingNav />
      <main id="main" className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
        <h1 className="text-3xl leading-tight sm:text-4xl">Contact us</h1>
        <p className="mt-3 max-w-lg text-muted">Email us about the product, your account or your data.</p>
        <p className="mt-4 text-lg"><ContactEmail /></p>
      </main>
      <MarketingFooter />
    </div>
  );
}
