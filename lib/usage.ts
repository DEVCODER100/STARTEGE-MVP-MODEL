import { getDb } from "./db";
import { LimitError } from "./limit-error";

// ─── MVP daily limits ─────────────────────────────────────────────────────
// Stratège is in MVP testing — no payments yet. These caps keep API spend
// predictable while founders test the product.
export const MVP_LIMITS = {
  posts: 10, // text generations per day
} as const;

// Image spend caps. Counted per UTC day in daily_usage; override with env variables.
const envLimit = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return process.env[name] && Number.isInteger(n) && n >= 0 ? n : fallback;
};
export const imageLimits = () => ({
  perUser: envLimit("IMAGE_DAILY_LIMIT_PER_USER", 20),
  global: envLimit("IMAGE_DAILY_LIMIT_GLOBAL", 200),
});

export const MVP_LIMIT_MESSAGE =
  "You've reached today's free limit — nice work getting through it. Everything resets tomorrow, so come back then and pick up right where you left off. Limits stay small during early access so every creation comes back fast and reliable for you.";

function today(): string {
  // YYYY-MM-DD in India time, so "resets tomorrow" means midnight IST, not 5:30 am.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export interface UsageSnapshot {
  posts: { used: number; limit: number; remaining: number };
  images: { used: number; limit: number; remaining: number };
}

export async function getUsage(userId: string): Promise<UsageSnapshot> {
  const sql = getDb();
  const rows = await sql`
    SELECT post_count, image_count
    FROM daily_usage
    WHERE user_id = ${userId} AND day = ${today()}
    LIMIT 1
  `;
  const post = rows[0]?.post_count ?? 0;
  const image = rows[0]?.image_count ?? 0;
  return {
    posts: {
      used: post,
      limit: MVP_LIMITS.posts,
      remaining: Math.max(0, MVP_LIMITS.posts - post),
    },
    images: {
      used: image,
      limit: imageLimits().perUser,
      remaining: Math.max(0, imageLimits().perUser - image),
    },
  };
}

export async function canGeneratePost(userId: string): Promise<boolean> {
  const u = await getUsage(userId);
  return u.posts.remaining > 0;
}

/** Read-only check for friendly early replies. withImages() is what enforces the cap. */
export async function canGenerateImage(userId: string, n = 1, sql = getDb()): Promise<boolean> {
  const { perUser, global } = imageLimits();
  const rows = await sql`
    SELECT COALESCE(SUM(image_count), 0)::int AS total,
           COALESCE(SUM(image_count) FILTER (WHERE user_id = ${userId}), 0)::int AS mine
    FROM daily_usage WHERE day = ${today()}
  `;
  return rows[0].mine + n <= perUser && rows[0].total + n <= global;
}

/**
 * Take n image slots before spending money. The per-user cap is enforced inside the write, so
 * parallel requests cannot pass it. The global cap can be exceeded by requests that reserve
 * in the same instant.
 */
export async function reserveImages(userId: string, n: number, sql = getDb()): Promise<boolean> {
  const { perUser, global } = imageLimits();
  if (n > perUser) return false;
  const rows = await sql`
    INSERT INTO daily_usage (user_id, day, image_count)
    SELECT ${userId}::uuid, ${today()}::date, ${n}::int
    WHERE (SELECT COALESCE(SUM(image_count), 0) FROM daily_usage WHERE day = ${today()}::date) + ${n}::int <= ${global}::int
    ON CONFLICT (user_id, day) DO UPDATE
      SET image_count = daily_usage.image_count + ${n}::int
      WHERE daily_usage.image_count + ${n}::int <= ${perUser}::int
    RETURNING image_count
  `;
  return rows.length > 0;
}

export async function refundImages(userId: string, n: number, sql = getDb()): Promise<void> {
  await sql`
    UPDATE daily_usage SET image_count = GREATEST(0, image_count - ${n}::int)
    WHERE user_id = ${userId} AND day = ${today()}::date
  `;
}

/** Run a paid image call inside the caps; the slots are returned if it throws. */
export async function withImages<T>(userId: string, n: number, run: () => Promise<T>, sql = getDb()): Promise<T> {
  if (!(await reserveImages(userId, n, sql))) throw new LimitError(MVP_LIMIT_MESSAGE);
  try {
    const result = await run();
    // A placeholder after a provider failure is not something the user should pay for.
    if ((result as { fallback?: unknown } | null | undefined)?.fallback === true) await refundImages(userId, n, sql);
    return result;
  } catch (e) {
    await refundImages(userId, n, sql);
    throw e;
  }
}

// Atomically +1 the post counter. Returns the new count.
export async function consumePost(userId: string): Promise<number> {
  const sql = getDb();
  const rows = await sql`
    INSERT INTO daily_usage (user_id, day, post_count)
    VALUES (${userId}, ${today()}, 1)
    ON CONFLICT (user_id, day)
    DO UPDATE SET post_count = daily_usage.post_count + 1
    RETURNING post_count
  `;
  return rows[0].post_count as number;
}

/**
 * Atomically reserve one post generation, enforcing the daily cap in the SAME
 * statement so concurrent requests can't both pass a separate check (TOCTOU).
 * Returns { ok: false } when the user is already at the limit — no increment.
 * Pair with refundPost() if the downstream generation hard-fails.
 */
export async function consumePostIfAllowed(
  userId: string
): Promise<{ ok: boolean; used: number }> {
  const sql = getDb();
  const rows = await sql`
    INSERT INTO daily_usage (user_id, day, post_count)
    VALUES (${userId}, ${today()}, 1)
    ON CONFLICT (user_id, day) DO UPDATE
      SET post_count = daily_usage.post_count + 1
      WHERE daily_usage.post_count < ${MVP_LIMITS.posts}
    RETURNING post_count
  `;
  if (rows.length === 0) return { ok: false, used: MVP_LIMITS.posts };
  return { ok: true, used: rows[0].post_count as number };
}

// Give back a reserved post slot when a generation fails after reserving.
export async function refundPost(userId: string): Promise<void> {
  const sql = getDb();
  await sql`
    UPDATE daily_usage
    SET post_count = GREATEST(0, post_count - 1)
    WHERE user_id = ${userId} AND day = ${today()}
  `;
}
