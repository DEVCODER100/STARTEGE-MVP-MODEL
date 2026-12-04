import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="site-theme mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center px-6">
      <h1 className="text-3xl leading-tight">Page not found</h1>
      <p className="mt-3 text-muted">The link may be old or the page may have moved. Error 404.</p>
      <Link href="/" className="tap mt-6 underline underline-offset-4">
        Go to the home page
      </Link>
    </main>
  );
}
