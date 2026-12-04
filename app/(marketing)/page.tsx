import { pageMeta, SITE_NAME, SITE_URL } from "@/lib/site";
import { MarketingNav, MarketingFooter } from "@/components/marketing/Chrome";
import { HeroLinkForm } from "@/components/marketing/HeroLinkForm";
import { HeroSample, SampleAds } from "@/components/marketing/SampleAds";
import { CreateAdButton } from "@/components/marketing/CreateAdButton";

const gets = [
  ["Marketing plan", "Who the ad is for, what it should say and which channel to post it on."],
  ["Ad image", "An image made for your business, which you can download as a JPG."],
  ["Caption", "Text to post with the image, with a button to copy it."],
];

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

const section = "mx-auto max-w-5xl scroll-mt-20 border-t border-rule px-5 py-12 sm:px-8 sm:py-16";
const heading = "text-2xl leading-tight sm:text-3xl";

export const metadata = pageMeta("/", "Stratège: turn your business link into ad images", "Paste your website link and get a marketing plan, an ad image and a caption. Free during private beta.");

export default function LandingPage() {
  return (
    <div className="site-theme min-h-screen bg-paper">
      <MarketingNav />

      <script
        type="application/ld+json"
        // Static values from our own code only.
        dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/stratege-logomark.png` }) }}
      />
      <main id="main">
        <section className="mx-auto grid max-w-5xl gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="min-w-0">
            <h1 className="max-w-xl text-balance text-3xl leading-tight sm:text-[2.5rem]">
              Turn your business link into ad images
            </h1>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-muted">
              Paste your website link. Stratège gives you a marketing plan, an ad image and a caption.
            </p>
            <HeroLinkForm />
            <p className="mt-3 text-sm text-muted">Free during private beta. No credit card.</p>
          </div>
          <HeroSample />
        </section>

        <section id="get" className={section}>
          <h2 className={heading}>What you get</h2>
          <dl className="mt-6 max-w-2xl divide-y divide-rule border-y border-rule">
            {gets.map(([term, body]) => (
              <div key={term} className="gap-6 py-4 sm:grid sm:grid-cols-[12rem_1fr]">
                <dt className="font-semibold">{term}</dt>
                <dd className="mt-1 text-muted sm:mt-0">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="how" className={section}>
          <h2 className={heading}>How it works</h2>
          <ol className="mt-6 max-w-2xl list-decimal space-y-4 pl-5">
            {steps.map(([title, body]) => (
              <li key={title}>
                <h3 className="text-base">{title}</h3>
                <p className="mt-1 leading-relaxed text-muted">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="samples" className={section}>
          <h2 className={heading}>Sample ads</h2>
          <p className="mb-8 mt-3 max-w-lg text-muted">
            Illustrations of different layouts and colours, for made-up businesses. They are not real output.
          </p>
          <SampleAds />
        </section>

        <section id="questions" className={section}>
          <h2 className={heading}>Questions</h2>
          <dl className="mt-6 max-w-2xl space-y-5">
            {faqs.map(([q, a]) => (
              <div key={q}>
                <dt className="font-semibold">{q}</dt>
                <dd className="mt-1 leading-relaxed text-muted">{a}</dd>
              </div>
            ))}
          </dl>
          <CreateAdButton className="mt-8" />
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
