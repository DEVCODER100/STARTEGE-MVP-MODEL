"use client";

import Link from "next/link";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CONSENT_EVENT, OPEN_EVENT, mirrorConsent, readConsent, saveConsent, type Consent } from "@/lib/consent";

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;
const choice = "h-11 flex-1 rounded border border-ink bg-paper px-4 text-sm font-medium text-ink hover:bg-tint";

type Gtag = (...args: unknown[]) => void;

/** Cookie banner with equal Accept and Reject, and Google Analytics only after Accept. */
export function CookieBanner() {
  const [consent, setConsent] = useState<Consent>(null);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const now = readConsent();
    if (now) mirrorConsent(now); // choices made before the server could read them
    setConsent(now);
    setOpen(now === null);
    const changed = (e: Event) => setConsent((e as CustomEvent).detail);
    const show = () => setOpen(true);
    window.addEventListener(CONSENT_EVENT, changed);
    window.addEventListener(OPEN_EVENT, show);
    return () => {
      window.removeEventListener(CONSENT_EVENT, changed);
      window.removeEventListener(OPEN_EVENT, show);
    };
  }, []);

  // Page views are sent without query strings.
  useEffect(() => {
    if (consent !== "granted" || !GA_ID) return;
    const w = window as unknown as { dataLayer?: unknown[]; gtag?: Gtag };
    if (!w.gtag) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        // gtag.js expects the arguments object itself.
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", GA_ID, { send_page_view: false });
    }
    w.gtag("event", "page_view", { page_location: window.location.origin + pathname });
  }, [consent, pathname]);

  const answer = (value: "granted" | "denied") => {
    saveConsent(value);
    setOpen(false);
  };

  return (
    <>
      {consent === "granted" && GA_ID && <Script src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`} />}
      {open && (
        <section aria-label="Cookie choices" className="fixed inset-x-3 bottom-3 z-[90] mx-auto max-w-xl rounded-artifact border border-ink bg-paper p-4 shadow-elevated">
          <p className="text-sm text-ink">
            We use essential cookies to sign you in. With your permission we also use analytics cookies to see how the
            product is used. <Link href="/cookies" className="underline">Cookie policy</Link>
          </p>
          <div className="mt-3 flex gap-3">
            <button type="button" className={choice} onClick={() => answer("denied")}>Reject analytics</button>
            <button type="button" className={choice} onClick={() => answer("granted")}>Accept analytics</button>
          </div>
        </section>
      )}
    </>
  );
}
