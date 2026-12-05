// Age rules (no database, no framework): used by sign-up, Google sign-in and the access checks.
// The date of birth is turned into a band and dropped. It is never stored.
export type AgeBand = "under_16" | "16_17" | "18_plus";

export const AGE_OK_COOKIE = "stratege.age_ok";
export const AGE_BLOCK_COOKIE = "stratege.age_block";
export const AGE_OK_SECONDS = 30 * 60;
export const AGE_BLOCK_SECONDS = 24 * 60 * 60;

/** null = not a believable date of birth. "Today" is the date in India. */
export function ageBand(dob: unknown, now: Date = new Date()): AgeBand | null {
  const m = typeof dob === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const born = new Date(Date.UTC(y, mo - 1, d));
  if (born.getUTCMonth() !== mo - 1 || born.getUTCDate() !== d) return null;
  const today = new Date(now.getTime() + 5.5 * 3600_000);
  const hadBirthday = today.getUTCMonth() + 1 > mo || (today.getUTCMonth() + 1 === mo && today.getUTCDate() >= d);
  const age = today.getUTCFullYear() - y - (hadBirthday ? 0 : 1);
  // Under 5 is a slip, not an answer: an empty phone date picker offers today.
  if (age < 5 || age > 120) return null;
  return age >= 18 ? "18_plus" : age >= 16 ? "16_17" : "under_16";
}

async function sign(value: string): Promise<string> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`age:${value}`));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Proof that this browser passed the 18+ check recently. */
export async function ageToken(now = Date.now()): Promise<string> {
  const expires = String(now + AGE_OK_SECONDS * 1000);
  return `${expires}.${await sign(expires)}`;
}

export async function validAgeToken(token: string | undefined, now = Date.now()): Promise<boolean> {
  const [expires, mac, extra] = (token ?? "").split(".");
  if (!expires || !mac || extra !== undefined || !(Number(expires) > now)) return false;
  const good = await sign(expires);
  let diff = good.length ^ mac.length;
  for (let i = 0; i < good.length; i++) diff |= good.charCodeAt(i) ^ mac.charCodeAt(i);
  return diff === 0;
}

type CookieReader = { get(name: string): { value: string } | undefined };

/** May this browser create a new account? A refusal wins over an earlier pass. */
export async function mayCreateAccount(jar: CookieReader): Promise<boolean> {
  return !jar.get(AGE_BLOCK_COOKIE) && validAgeToken(jar.get(AGE_OK_COOKIE)?.value);
}

export const ageCookie = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge,
});
