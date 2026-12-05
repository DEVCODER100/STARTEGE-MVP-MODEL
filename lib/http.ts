import { NextResponse } from "next/server";
import { LimitError } from "./limit-error";
import { PlacementError } from "./placement";
import { AccountRestricted } from "./access";

// Central error responder for API routes. Logs the real error server-side and
// returns a generic message to the client so DB/driver internals never leak.
// Preserves the "Unauthenticated" → 401 mapping every route relied on.
export function errorJson(
  e: unknown,
  opts: { fallback?: string; status?: number } = {}
): NextResponse {
  if (e instanceof LimitError) {
    return NextResponse.json({ error: e.message, mvpLimit: true }, { status: 429 });
  }
  if (e instanceof AccountRestricted) {
    return NextResponse.json({ error: e.message, restricted: e.reason }, { status: 403 });
  }
  if (e instanceof PlacementError) {
    return NextResponse.json({ error: e.message }, { status: 422 });
  }
  const isUnauth = e instanceof Error && e.message === "Unauthenticated";
  const status = isUnauth ? 401 : opts.status ?? 500;

  // Server-side visibility (never sent to the client).
  if (!isUnauth) {
    console.error("[api-error]", e instanceof Error ? e.stack ?? e.message : e);
  }

  const message = isUnauth
    ? "Unauthorized"
    : opts.fallback ?? "Something went wrong. Please try again.";
  return NextResponse.json({ error: message }, { status });
}
