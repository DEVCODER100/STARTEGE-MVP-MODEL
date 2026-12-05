import { auth } from "@/auth";
import { getDb } from "./db";
import { redirect } from "next/navigation";
import { AccountRestricted, restriction, sessionStillValid } from "./access";

/**
 * Get the local users row for the currently signed-in (NextAuth) user.
 * Throws if unauthenticated.
 *
 * Note: with NextAuth + our credentials/Google flow, the row is created at
 * signup/first-OAuth-login, so we just look it up here. We keep the name
 * `getOrCreateUser` for backward compatibility with all existing API routes.
 */
export async function getOrCreateUser(opts: { allowRestricted?: boolean } = {}) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new Error("Unauthenticated");

  const sql = getDb();
  const rows = await sql`SELECT * FROM users WHERE id = ${userId} LIMIT 1`;
  if (rows[0] && sessionStillValid(session.user.provider, rows[0])) {
    // Refused by default, so a new route is covered without remembering to ask.
    const blocked = opts.allowRestricted ? null : restriction(rows[0]);
    if (blocked) throw new AccountRestricted(blocked);
    return rows[0];
  }

  // Defensive: if the session points to a missing user (deleted), surface it.
  throw new Error("Unauthenticated");
}

/** getOrCreateUser for pages: sends the visitor to the right screen instead of throwing. */
export async function pageUser() {
  return getOrCreateUser().catch((e) => redirect(e instanceof AccountRestricted ? "/age-check" : "/login?expired=1"));
}
