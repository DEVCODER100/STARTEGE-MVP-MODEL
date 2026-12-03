import Link from "next/link";
import { CookieSettings } from "@/components/legal/CookieSettings";
import { LogoMark } from "@/components/ui/Logo";
import { DeskButton } from "@/components/ui/primitives";

export function MarketingNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-white/90 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="tap flex items-center gap-2" aria-label="Stratège home">
          <LogoMark size={24} />
          <span className="font-display text-lg text-ink">Stratège</span>
        </Link>
        <nav className="hidden items-center gap-7 text-sm text-ink/80 md:flex">
          <a href="/#how" className="tap hover:text-ink">How it works</a>
          <a href="/#samples" className="tap hover:text-ink">Sample ads</a>
          <a href="/#questions" className="tap hover:text-ink">Questions</a>
          <Link href="/pricing" className="tap hover:text-ink">Pricing</Link>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className="tap hidden text-sm text-ink/80 hover:text-ink sm:inline-flex">
            Log in
          </Link>
          <DeskButton href="/signup" size="sm" variant="secondary">
            Start free
          </DeskButton>
        </div>
      </div>
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-rule bg-white text-ink">
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row">
          <div className="max-w-xs">
            <span className="font-display text-xl">Stratège</span>
            <p className="mt-2 text-sm text-muted">
              A personal strategy desk for founders. Business moments in, finished
              marketing out.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-10 text-sm sm:grid-cols-3">
            <div className="space-y-2">
              <p className="text-muted">Product</p>
              <Link href="/pricing" className="tap block text-ink/80 hover:text-ink">Pricing</Link>
              <Link href="/contact" className="tap block text-ink/80 hover:text-ink">Contact</Link>
            </div>
            <div className="space-y-2">
              <p className="text-muted">Start</p>
              <Link href="/signup" className="tap block text-ink/80 hover:text-ink">Sign up</Link>
              <Link href="/login" className="tap block text-ink/80 hover:text-ink">Log in</Link>
            </div>
            <div className="space-y-2">
              <p className="text-muted">Legal</p>
              <Link href="/privacy" className="tap block text-ink/80 hover:text-ink">Privacy</Link>
              <Link href="/terms" className="tap block text-ink/80 hover:text-ink">Terms</Link>
              <Link href="/refunds" className="tap block text-ink/80 hover:text-ink">Refunds</Link>
              <Link href="/cookies" className="tap block text-ink/80 hover:text-ink">Cookies</Link>
              <CookieSettings />
            </div>
          </div>
        </div>
        <div className="mt-10 flex flex-col justify-between gap-2 border-t border-rule pt-6 text-xs text-muted sm:flex-row">
          <span>Private beta · Made in India</span>
          <span>© {new Date().getFullYear()} Stratège</span>
        </div>
      </div>
    </footer>
  );
}
