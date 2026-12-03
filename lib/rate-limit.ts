// Fixed-window limits shared through the database (works in Edge middleware and Node).
// Until scripts/sql/rate-limits.sql has been run it falls back to per-instance memory.
import { getDb } from "./db";
import { rateLimit } from "./security";

/** Count one hit; false once more than `max` happened inside the window. */
export async function hitDb(key: string, max: number, windowSeconds: number, sql = getDb()): Promise<boolean> {
  const rows = await sql`
    INSERT INTO rate_limits AS r (key) VALUES (${key})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN r.window_start < now() - make_interval(secs => ${windowSeconds}::int) THEN 1 ELSE r.count + 1 END,
      window_start = CASE WHEN r.window_start < now() - make_interval(secs => ${windowSeconds}::int) THEN now() ELSE r.window_start END
    RETURNING count
  `;
  return (rows[0].count as number) <= max;
}

let retryDbAt = 0;

export async function allow(key: string, max: number, windowSeconds: number): Promise<boolean> {
  if (Date.now() >= retryDbAt) {
    try {
      return await hitDb(key, max, windowSeconds);
    } catch (e) {
      retryDbAt = Date.now() + 60_000;
      console.error("[rate-limit] shared store unavailable, using memory:", e instanceof Error ? e.message : e);
    }
  }
  return rateLimit("shared", key, max, windowSeconds * 1000).ok;
}

/** Short one-way tag, so logs and keys hold no email or IP address. */
export async function tag(value: string): Promise<string> {
  const data = new TextEncoder().encode(`${process.env.AUTH_SECRET ?? ""}:${value}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(hash.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const clientIp = (req: Request) =>
  req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

export function logSecurity(event: string, detail: Record<string, string | number>) {
  console.warn(JSON.stringify({ security: event, ...detail }));
}
