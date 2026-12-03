"use client";

import { OPEN_EVENT } from "@/lib/consent";

export function CookieSettings() {
  return (
    <button type="button" className="tap block text-ink/80 hover:text-ink" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Cookie settings
    </button>
  );
}
