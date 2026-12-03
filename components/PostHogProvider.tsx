"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import posthog from "posthog-js";
import { CONSENT_EVENT, readConsent } from "@/lib/consent";
import { PostHogProvider as PHProvider, usePostHog } from "posthog-js/react";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    setAllowed(readConsent() === "granted");
    const changed = (e: Event) => setAllowed((e as CustomEvent).detail === "granted");
    window.addEventListener(CONSENT_EVENT, changed);
    return () => window.removeEventListener(CONSENT_EVENT, changed);
  }, []);

  useEffect(() => {
    if (!KEY || !allowed) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((posthog as any).__loaded) return;
    posthog.init(KEY, {
      api_host: HOST,
      capture_pageview: false, // we capture manually (App Router)
      capture_pageleave: true,
      autocapture: false,
      disable_session_recording: true,
      person_profiles: "identified_only", // only build profiles for logged-in users
    });
  }, [allowed]);

  // The trackers only mount after consent; children keep the same place in the tree.
  return (
    <PHProvider client={posthog}>
      {KEY && allowed && (
        <>
          <Suspense fallback={null}>
            <PageviewTracker />
          </Suspense>
          <IdentifyUser />
        </>
      )}
      {children}
    </PHProvider>
  );
}

/** Capture a $pageview on every route change. */
function PageviewTracker() {
  const pathname = usePathname();
  const ph = usePostHog();

  useEffect(() => {
    if (!pathname || !ph) return;
    ph.capture("$pageview", { $current_url: window.location.origin + pathname });
  }, [pathname, ph]);

  return null;
}

/** Tie events to the real signed-in user (id + email + name). */
function IdentifyUser() {
  const { data: session, status } = useSession();
  const ph = usePostHog();

  useEffect(() => {
    if (!ph) return;
    if (status === "authenticated" && session?.user) {
      if (session.user.id) ph.identify(session.user.id);
    } else if (status === "unauthenticated") {
      ph.reset();
    }
  }, [status, session, ph]);

  return null;
}
