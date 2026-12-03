import { MarketingFooter, MarketingNav } from "@/components/marketing/Chrome";
import { pageMeta } from "@/lib/site";
import { ContactForm } from "./ContactForm";

export const metadata = pageMeta("/contact", "Contact Stratège", "Send the Stratège team a question about the product, your account or your data.");

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-white">
      <MarketingNav />
      <main id="main" className="mx-auto max-w-xl px-5 py-14 sm:px-8">
        <h1 className="font-display text-4xl text-ink">Contact us</h1>
        <p className="mt-3 text-muted">Questions about the product, your account or your data.</p>
        <ContactForm />
      </main>
      <MarketingFooter />
    </div>
  );
}
