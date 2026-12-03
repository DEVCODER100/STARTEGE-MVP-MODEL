"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
type Api = { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void };

/** Renders nothing unless a site key is configured. Remount (change `key`) for a fresh token. */
export default function Turnstile({ onToken }: { onToken: (t: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const api = (window as unknown as { turnstile?: Api }).turnstile;
    if (!ready || !api || !box.current) return;
    const id = api.render(box.current, {
      sitekey: SITE_KEY,
      callback: onToken,
      "expired-callback": () => onToken(""),
    });
    return () => api.remove(id);
  }, [ready, onToken]);

  if (!SITE_KEY) return null;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => setReady(true)} />
      <div ref={box} />
    </>
  );
}
