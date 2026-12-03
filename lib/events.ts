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
  | "login_attempt"
  | "login_failed"
  | "login_throttled"
  | "admin_view"
  | "admin_denied";

/**
 * Fire-and-forget behaviour log. Never throws — analytics must not break UX.
 */
export async function logEvent(
  userId: string | null,
  type: EventType,
  metadata?: Record<string, unknown>
): Promise<void> {
  try {
    const sql = getDb();
    await sql`
      INSERT INTO events (user_id, type, metadata)
      VALUES (
        ${userId},
        ${type},
        ${metadata ? JSON.stringify(metadata) : null}::jsonb
      )
    `;
  } catch {
    // swallow
  }
}
