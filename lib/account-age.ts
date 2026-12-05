import { getDb } from "./db";
import type { AgeBand } from "./age";

/** Answered once only. Under 18: suspended for review, nothing deleted. */
export async function recordAge(userId: string, band: AgeBand, sql = getDb()): Promise<void> {
  const adult = band === "18_plus";
  await sql`
    UPDATE users SET
      age_band = ${band},
      age_checked_at = now(),
      status = CASE WHEN ${adult}::boolean THEN status ELSE 'suspended' END,
      status_reason = CASE WHEN ${adult}::boolean THEN status_reason ELSE 'under_18' END,
      status_changed_at = CASE WHEN ${adult}::boolean THEN status_changed_at ELSE now() END
    WHERE id = ${userId} AND age_band IS NULL
  `;
}
