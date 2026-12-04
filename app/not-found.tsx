import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center bg-white px-6">
      <h1 className="text-3xl leading-tight">Page not found</h1>
      <p className="mt-3 text-muted">The link may be old or the page may have moved. Error 404.</p>
      <Link href="/" className="mt-6 inline-flex h-11 items-center rounded bg-accent px-5 font-medium text-ink hover:bg-accent-hover">
        Go to the home page
      </Link>
    </main>
  );
}
