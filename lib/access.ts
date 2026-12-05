// Pure authorisation rules (no I/O), shared by routes and tests.
import { ADMIN_EMAILS } from "./events";

/**
 * Passwords are never email-verified, so an email match alone proves nothing. Admin needs a
 * Google sign-in (Google vouches for the address) or a user id listed in ADMIN_USER_IDS.
 */
export function isAdmin(u: { id?: string | null; email?: string | null; provider?: string | null }): boolean {
  const ids = (process.env.ADMIN_USER_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (u.id && ids.includes(u.id)) return true;
  return u.provider === "google" && !!u.email && ADMIN_EMAILS.includes(u.email.toLowerCase());
}

/**
 * Google linking removes an unverified password. A password session that outlives that
 * removal belongs to whoever set the password, so it is no longer accepted.
 */
export function sessionStillValid(provider: string | undefined, row: { password_hash?: unknown }): boolean {
  return !(provider === "credentials" && !row.password_hash);
}

export type Restriction = "age" | "suspended";

/** Why a signed-in account may not use the product. Anything but a checked, active adult is refused. */
export function restriction(row: { age_band?: unknown; status?: unknown }): Restriction | null {
  if (row.status !== undefined && row.status !== "active") return "suspended";
  return row.age_band === "18_plus" ? null : "age";
}

export class AccountRestricted extends Error {
  constructor(public reason: Restriction) {
    super(reason === "age" ? "Please confirm your date of birth to continue." : "This account is suspended.");
  }
}

/** The only user fields that may be sent to a browser. */
export function publicUser(u: Record<string, unknown>) {
  return { id: u.id, email: u.email, name: u.name, image: u.image, plan: u.plan };
}
