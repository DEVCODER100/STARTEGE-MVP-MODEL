"use client";

import "./globals.css";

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
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center p-6 font-sans">
        <div>
          <h1 className="mb-2 text-2xl">Something went wrong.</h1>
          <p className="mb-5 text-muted">Please reload the page.</p>
          <button
            onClick={reset}
            className="h-11 rounded border border-rule bg-white px-5 font-medium text-ink hover:border-ink/40 hover:bg-tint"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
