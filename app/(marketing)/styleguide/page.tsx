import { NOINDEX } from "@/lib/site";
import Link from "next/link";
import { DeskButton, Pill, StatusTag } from "@/components/ui/primitives";
import { LogoMark } from "@/components/ui/Logo";

const colors = [
  ["Background", "bg"], ["Text", "fg"], ["Accent", "accent"], ["Muted text", "fg-muted"],
  ["Border", "line"], ["Strong border", "line-strong"], ["Tint", "tint"], ["Accent tint", "accent-tint"],
];

export const metadata = NOINDEX;

export default function StyleGuidePage() {
  return (
    <main id="main" className="min-h-screen bg-paper">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-rule bg-paper/90 px-5 backdrop-blur">
        <Link href="/" className="tap flex items-center gap-2">
          <LogoMark size={22} />
          <span className="font-display text-base text-ink">Design system</span>
        </Link>
        <Link href="/" className="tap text-sm text-muted hover:text-ink">Back to site</Link>
      </header>
      <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
        <h1 className="mt-2 font-display text-4xl text-ink">Design tokens and components</h1>
        <p className="mt-2 max-w-xl text-muted">White, near-black and one orange.</p>

        <section className="mt-10 border-t border-rule py-9">
          <h2 className="mb-5 font-display text-2xl text-ink">Color</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {colors.map(([name, token]) => (
              <div key={name} className="overflow-hidden rounded-card border border-rule bg-white">
                <div className="h-16" style={{ background: `rgb(var(--${token}))` }} />
                <div className="p-2.5"><p className="text-sm font-medium text-ink">{name}</p><p className="text-xs text-muted">--{token}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-rule py-9">
          <h2 className="mb-5 font-display text-2xl text-ink">Typography</h2>
          <p className="font-display text-4xl">Your business link in. Your next ad out.</p>
          <p className="mt-3 max-w-xl">Instrument Sans for headings, body text and the interface.</p>
          <p className="label mt-2">Small label in sentence case</p>
        </section>

        <section className="border-t border-rule py-9">
          <h2 className="mb-5 font-display text-2xl text-ink">Controls</h2>
          <div className="flex flex-wrap items-center gap-3 rounded-card border border-rule bg-white p-5">
            <DeskButton>Primary</DeskButton>
            <DeskButton variant="secondary">Secondary</DeskButton>
            <DeskButton variant="ghost">Ghost</DeskButton>
            <DeskButton disabled>Disabled</DeskButton>
            <input aria-label="Example field" placeholder="yourbusiness.com" className="h-11 w-56 px-3 text-sm" />
            <Pill selected>Selected</Pill>
            <Pill>Unselected</Pill>
            <StatusTag status="Ready to review" />
          </div>
        </section>

        <section className="border-t border-rule py-9">
          <h2 className="mb-5 font-display text-2xl text-ink">Working surfaces</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-card border border-rule bg-white p-5">Panel with a thin border</div>
            <div className="rounded-card border border-rule bg-tint p-5">Tinted panel</div>
          </div>
        </section>
      </div>
    </main>
  );
}
