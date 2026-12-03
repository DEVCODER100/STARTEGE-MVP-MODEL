/** A post-login destination on our own site; anything else becomes the dashboard. */
export function safeNext(raw: string, fallback = "/dashboard"): string {
  const base = "http://app.invalid";
  try {
    const u = new URL(raw, base);
    if (!raw.startsWith("/") || u.origin !== base || u.pathname.startsWith("//")) return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
