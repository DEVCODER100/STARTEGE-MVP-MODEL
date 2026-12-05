import { cookies } from "next/headers";
import { CONSENT_KEY } from "./consent";
import { getDb } from "./db";

// Who can see the /admin dashboard.
export const ADMIN_EMAILS = ["dg19121912@gmail.com"];

export type EventType =
  | "login"
  | "signup"
  | "voice_saved"
  | "post_generated"
  | "angle_regenerated"
  | "angle_copied"
  | "image_generated"
  | "image_downloaded"
  | "limit_hit"
  | "onboarding_started"
  | "onboarding_step"
  | "first_ad"
  | "ad_feedback"
  | "admin_view"
  | "admin_denied";

// Access records for the admin page: security logs, kept whatever the cookie choice.
const SECURITY_EVENTS: EventType[] = ["admin_view", "admin_denied"];

/** True only when this request carries an "accept analytics" choice. No answer means no. */
function requestConsented(): boolean {
  try {
    return cookies().get(CONSENT_KEY)?.value === "granted";
  } catch {
    return false; // not inside a request
  }
}

/**
 * Fire-and-forget behaviour log. Written only with analytics consent, and only for a
 * checked, active adult account. Never throws — analytics must not break UX.
 */
export async function logEvent(
  userId: string | null,
  type: EventType,
  metadata?: Record<string, unknown>,
  deps: { consented?: boolean; sql?: ReturnType<typeof getDb> } = {}
): Promise<void> {
  try {
    const security = SECURITY_EVENTS.includes(type);
    if (!security && !(deps.consented ?? requestConsented())) return;
    const sql = deps.sql ?? getDb();
    await sql`
      INSERT INTO events (user_id, type, metadata)
      SELECT ${userId}::uuid, ${type}::text, ${metadata ? JSON.stringify(metadata) : null}::jsonb
      WHERE ${security}::boolean
         OR EXISTS (SELECT 1 FROM users WHERE id = ${userId}::uuid AND age_band = '18_plus' AND status = 'active')
    `;
  } catch {
    // swallow
  }
}
