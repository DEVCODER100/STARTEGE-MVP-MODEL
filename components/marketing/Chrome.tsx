import Link from "next/link";
import { CookieSettings } from "@/components/legal/CookieSettings";
import { ContactEmail } from "@/components/marketing/ContactEmail";
import { CreateAdButton } from "@/components/marketing/CreateAdButton";
import { ThemeToggle } from "@/components/marketing/ThemeToggle";
import { LogoMark } from "@/components/ui/Logo";

const link = "tap text-ink/80 hover:text-ink";

export function MarketingNav() {
  return (
    <header className="border-b border-rule bg-paper md:sticky md:top-0 md:z-40">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 px-5 py-2.5 sm:px-8">
        <Link href="/" className="brand tap flex items-center gap-2" aria-label="Stratège home">
          <LogoMark size={24} />
          <span className="font-display text-lg">Stratège</span>
        </Link>
        {/* Second row on phones, between logo and button on wider screens. */}
        <nav className="order-last flex w-full flex-wrap items-center gap-x-3 text-sm md:order-none md:ml-auto md:w-auto md:gap-x-5 lg:gap-x-7">
          <Link href="/#how" className={link}>How it works</Link>
          <Link href="/pricing" className={link}>Pricing</Link>
          <Link href="/contact" className={link}>Contact</Link>
          <Link href="/login" className={link}>Log in</Link>
          <ThemeToggle />
        </nav>
        <CreateAdButton />
      </div>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-rule bg-paper text-ink">
      <div className="mx-auto max-w-5xl px-5 py-10 text-sm sm:px-8">
        <span className="brand font-display text-xl">Stratège</span>
        <p className="mt-2 text-muted">A marketing plan, ad image and caption from your business link.</p>
        <p className="mt-3">Contact: <ContactEmail /></p>
        <nav aria-label="Footer" className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/pricing" className={link}>Pricing</Link>
          <Link href="/contact" className={link}>Contact</Link>
          <Link href="/login" className={link}>Log in</Link>
          <Link href="/privacy" className={link}>Privacy</Link>
          <Link href="/terms" className={link}>Terms</Link>
          <Link href="/refunds" className={link}>Refunds</Link>
          <Link href="/cookies" className={link}>Cookies</Link>
          <CookieSettings />
        </nav>
        <p className="mt-6 border-t border-rule pt-4 text-xs text-muted">
          Private beta · Made in India · © {new Date().getFullYear()} Stratège
        </p>
      </div>
    </footer>
  );
}
