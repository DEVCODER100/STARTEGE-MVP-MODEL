"use client";

// Route-level error boundary. Catches render/data errors in the page tree and
// offers a retry instead of crashing to a blank screen.
import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface for debugging; the message itself is never shown to the user.
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="site-theme mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center px-6">
      <h1 className="text-3xl leading-tight">Something went wrong</h1>
      <p className="mt-3 text-muted">This page did not load. Try again.</p>
      <div className="mt-6 flex flex-wrap items-center gap-5">
        <button onClick={reset} className="inline-flex h-11 items-center rounded border border-rule bg-paper px-5 font-medium text-ink hover:border-ink/40 hover:bg-tint">
          Try again
        </button>
        <a href="/" className="tap underline underline-offset-4">Go to the home page</a>
      </div>
    </main>
  );
}
