import { pageMeta, SITE_NAME, SITE_URL } from "@/lib/site";
import Link from "next/link";
import { MarketingNav, MarketingFooter } from "@/components/marketing/Chrome";
import { HeroLinkForm } from "@/components/marketing/HeroLinkForm";
import { HeroSampleStack, SampleAds } from "@/components/marketing/SampleAds";
import { TextLink } from "@/components/ui/primitives";

const steps = [
  ["Paste your link", "Stratège reads your website. No website? Describe your business in a few lines instead."],
  ["Check what we read", "Correct anything that's off, then choose your goal and any offer."],
  ["Get your ad", "See the plan, then your first ad image with a caption, ready to download."],
];

const faqs = [
  ["What if I don't have a website?", "Describe your business in your own words and Stratège works from that."],
  ["Can I change the text on my ad?", "Yes. You can edit the offer and button text after the ad is made."],
  ["What does it cost?", "Stratège is free while it is in private beta. No credit card is needed."],
  ["Is my brand data private?", "Your brand memory is yours. We don't sell it. To create your ads we send what you enter to our AI and hosting providers, listed in the privacy policy. Uploaded and generated images are stored at web addresses that anyone with the link can open."],
];

const section = "mx-auto max-w-6xl scroll-mt-16 px-5 py-20 sm:px-8 sm:py-24";
const heading = "text-3xl leading-tight sm:text-4xl";

export const metadata = pageMeta("/", "Stratège: turn your business link into ads", "Paste your website link and get a marketing plan and ad images you can post. Free during private beta.");

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <MarketingNav />

      <script
        type="application/ld+json"
        // Static values from our own code only.
        dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/stratege-logomark.png` }) }}
      />
      <main id="main">
        <section className="relative isolate overflow-hidden">
          <div className="hero-glow" aria-hidden />
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-24 sm:px-8 sm:py-36 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0">
              <h1 className="max-w-3xl text-[2.6rem] leading-[1.05] tracking-tight sm:text-6xl">
                Your business link in. Your next ad out.
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">
                Stratège turns your business link into a marketing plan and ad images you can post.
              </p>
              <HeroLinkForm />
              <p className="mt-4 text-sm text-muted">Free during private beta. No credit card.</p>
            </div>
            <HeroSampleStack />
          </div>
        </section>

        <section id="how" className={`${section} border-t border-rule`}>
          <h2 className={heading}>How it works</h2>
          <ol className="mt-10 grid gap-10 md:grid-cols-3">
            {steps.map(([title, body], i) => (
              <li key={title} className="border-t border-ink pt-5">
                <h3 className="text-xl">{i + 1}. {title}</h3>
                <p className="mt-3 leading-relaxed text-muted">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="samples" className={`${section} border-t border-rule`}>
          <h2 className={heading}>Sample ads</h2>
          <p className="mt-3 max-w-lg text-muted">
            Illustrations of different layouts and colours, for made-up businesses.
          </p>
          <div className="mt-10">
            <SampleAds />
          </div>
        </section>

        <section id="pricing" className={`${section} grid gap-8 border-t border-rule md:grid-cols-2`}>
          <h2 className={heading}>Pricing</h2>
          <div className="rounded-card border border-rule p-6">
            <p className="text-3xl font-semibold">Free</p>
            <p className="mt-2 max-w-md text-muted">
              Everything is included while we&apos;re in private beta. Paid plans aren&apos;t open yet.
            </p>
            <p className="mt-5">
              <TextLink href="/signup" className="tap">Sign up free</TextLink>
            </p>
          </div>
        </section>

        <section id="questions" className={`${section} grid gap-8 border-t border-rule md:grid-cols-2`}>
          <h2 className={heading}>Questions</h2>
          <div className="divide-y divide-rule border-y border-rule">
            {faqs.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="tap !flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}
                  <span aria-hidden className="text-xl text-muted group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 max-w-md leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="bg-accent text-ink">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <h2 className="max-w-xl text-3xl leading-tight sm:text-5xl">
              Your next ad starts with one link.
            </h2>
            <Link
              href="/signup"
              className="mt-8 inline-flex h-12 items-center rounded bg-ink px-6 font-medium text-white hover:bg-ink/85 focus-visible:outline-ink active:scale-[0.98]"
            >
              Create my ad
            </Link>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
