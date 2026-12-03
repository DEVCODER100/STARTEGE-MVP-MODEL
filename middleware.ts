import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { auth } from "@/auth";
import { guardApi } from "@/lib/api-guard";

const PROTECTED = [
  /^\/dashboard(\/|$)/,
  /^\/task(\/|$)/,
  /^\/brand(\/|$)/,
  /^\/library(\/|$)/,
  /^\/upgrade(\/|$)/,
  /^\/coach(\/|$)/,
  /^\/onboarding(\/|$)/,
  /^\/shipped(\/|$)/,
  /^\/admin(\/|$)/,
];

function isProtected(path: string) {
  return PROTECTED.some((re) => re.test(path));
}

export default auth(async (req) => {
  const { nextUrl } = req as unknown as { nextUrl: URL };
  const path = nextUrl.pathname;
  const session = (req as unknown as { auth?: { user?: { id?: string } } }).auth;
  const isAuthed = !!session;

  if (path.startsWith("/api/")) {
    const denied = await guardApi(req as unknown as Request, path, session?.user?.id);
    if (denied) {
      // next-auth's client reads `url`; without it a refused sign-in throws in the browser.
      const url = new URL("/login?error=RateLimit", nextUrl.origin).toString();
      return NextResponse.json({ error: denied.error, url }, { status: denied.status });
    }
  }

  if (isProtected(path) && !isAuthed) {
    const url = new URL("/login", nextUrl.origin);
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|map)).*)",
  ],
};
