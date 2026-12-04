"use client";

import "./globals.css";
import { THEME_KEY } from "@/lib/theme";

// This page replaces the root layout, so it picks the theme itself.
function theme() {
  if (typeof window === "undefined") return "light";
  let stored: string | null = null;
  try { stored = localStorage.getItem(THEME_KEY); } catch { /* storage blocked */ }
  if (stored === "dark" || stored === "light") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// Catches errors thrown in the root layout itself (providers, fonts). It must
// render its own <html>/<body> because it replaces the root layout.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  void error;
  return (
    <html lang="en" data-theme={theme()} suppressHydrationWarning>
      <body className="site-theme flex min-h-screen items-center justify-center p-6 font-sans">
        <div>
          <h1 className="mb-2 text-2xl">Something went wrong.</h1>
          <p className="mb-5 text-muted">Please reload the page.</p>
          <button
            onClick={reset}
            className="h-11 rounded border border-rule bg-paper px-5 font-medium text-ink hover:border-ink/40 hover:bg-tint"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
