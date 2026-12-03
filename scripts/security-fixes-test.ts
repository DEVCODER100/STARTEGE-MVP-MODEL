/**
 * Attack tests for the security fixes. In-memory Postgres (PGlite) built from lib/schema.sql;
 * no network, no real database, no paid calls.   npx tsx scripts/security-fixes-test.ts
 */
import { deleteAccount } from "../lib/account";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import sharp from "sharp";
import { isAdmin, publicUser, sessionStillValid } from "../lib/access";
import { safeNext } from "../lib/safe-next";
import { hitDb } from "../lib/rate-limit";
import { guardApi } from "../lib/api-guard";
import { reserveImages, refundImages, withImages } from "../lib/usage";
import { LimitError } from "../lib/limit-error";
import { handleWebhook, firstDelivery } from "../lib/webhook";
import { cleanImage, tooLarge } from "../lib/upload-check";
import { humanCheck } from "../lib/turnstile";
import { isAllowedImageUrl } from "../lib/storage";

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failed++;
};

(async () => {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec("CREATE TYPE plan_t AS ENUM ('free','starter','pro'); CREATE TYPE credit_txn_t AS ENUM ('purchase','use','bonus','refund');");
  await db.exec(readFileSync("lib/schema.sql", "utf8"));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sql: any = async (s: TemplateStringsArray, ...v: unknown[]) =>
    (await db.query(s.reduce((q, part, i) => q + "$" + i + part), v)).rows;
  const user = async (email: string) => (await sql`INSERT INTO users (email) VALUES (${email}) RETURNING id`)[0].id as string;
  let [a, b] = [await user("a@test.invalid"), await user("b@test.invalid")];

  // account deletion (in-memory database only)
  await sql`INSERT INTO security_logs (user_id, input, reason) VALUES (${a}, 'x', 'y')`;
  await sql`INSERT INTO brand_assets (user_id, asset_name, asset_type, asset_url) VALUES (${a}, 'n', 'other', 'https://x.public.blob.vercel-storage.com/a.png')`;
  const c = await user("c@test.invalid");
  const removed: string[] = [];
  await deleteAccount(a, sql, async (u) => void removed.push(u));
  const count = async (id: string) => (await sql`SELECT (SELECT count(*) FROM users WHERE id = ${id}) + (SELECT count(*) FROM security_logs WHERE user_id = ${id}) + (SELECT count(*) FROM brand_assets WHERE user_id = ${id}) AS n`)[0].n;
  check("deleteAccount removes rows and stored images", Number(await count(a)) === 0 && removed.length === 1);
  check("deleteAccount leaves other users", Number(await count(c)) === 1);
  a = await user("a@test.invalid");

  // identity
  check("password user with the admin email is NOT admin", !isAdmin({ id: a, email: "dg19121912@gmail.com", provider: "credentials" }));
  check("Google admin email is admin", isAdmin({ email: "dg19121912@gmail.com", provider: "google" }));
  check("no session is not admin", !isAdmin({}));
  check("stale password session rejected", !sessionStillValid("credentials", { password_hash: null }));
  check("normal password and Google sessions kept", sessionStillValid("credentials", { password_hash: "x" }) && sessionStillValid("google", {}));
  check("publicUser drops password_hash", !("password_hash" in publicUser({ id: a, password_hash: "h" })));

  // redirect
  for (const bad of ["//evil.example", "/\t/evil.example", "/\\evil.example", "https://evil.example", "/.//evil.example", "javascript:alert(1)"]) {
    check(`safeNext refuses ${JSON.stringify(bad)}`, safeNext(bad) === "/dashboard");
  }
  check("safeNext keeps a local path", safeNext("/task?x=1") === "/task?x=1");

  // rate limits (the real SQL)
  const hits = await Promise.all(Array.from({ length: 20 }, () => hitDb("k", 5, 60, sql)));
  check("20 parallel hits, limit 5 → exactly 5 pass", hits.filter(Boolean).length === 5);
  await sql`UPDATE rate_limits SET window_start = now() - interval '2 minutes' WHERE key = 'k'`;
  check("limit resets after the window", await hitDb("k", 5, 60, sql));
  const limit = (k: string, m: number, s: number) => hitDb(k, m, s, sql);
  const req = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
    new Request("http://app.test" + path, { method: "POST", body: "{}", ...init, headers: { host: "app.test", "x-real-ip": "1.1.1.1", ...init.headers } });
  const guard = (path: string, userId?: string, init?: Parameters<typeof req>[1]) => guardApi(req(path, init), path, userId, limit);
  let last = null;
  for (let i = 0; i < 6; i++) last = await guard("/api/auth/register");
  check("6th signup from one IP → 429", last?.status === 429);
  check("cross-site POST → 403", (await guard("/api/chats", a, { headers: { origin: "https://evil.example" } }))?.status === 403);
  check("same-origin POST allowed", (await guard("/api/chats", a, { headers: { origin: "http://app.test" } })) === null);
  check("first AI request allowed", (await guard("/api/chat", a, { body: "same" })) === null);
  check("identical AI request straight away → 409", (await guard("/api/chat", a, { body: "same" }))?.status === 409);
  check("same body from another user allowed", (await guard("/api/chat", b, { body: "same" })) === null);

  // image caps
  process.env.IMAGE_DAILY_LIMIT_PER_USER = "5";
  process.env.IMAGE_DAILY_LIMIT_GLOBAL = "7";
  const got = await Promise.all(Array.from({ length: 12 }, () => reserveImages(a, 1, sql)));
  check("12 parallel reservations, user cap 5 → 5", got.filter(Boolean).length === 5);
  check("global cap stops the second user at 7 total", (await reserveImages(b, 2, sql)) && !(await reserveImages(b, 1, sql)));
  await refundImages(b, 2, sql);
  await withImages(b, 1, async () => { throw new Error("provider down"); }, sql).catch(() => undefined);
  check("failed generation is refunded", (await sql`SELECT image_count FROM daily_usage WHERE user_id = ${b}`)[0].image_count === 0);
  let ran = false;
  const err = await withImages(a, 1, async () => { ran = true; }, sql).catch((e) => e);
  check("over the cap: provider is never called", err instanceof LimitError && !ran);

  await withImages(b, 1, async () => ({ fallback: true }), sql);
  check("placeholder result is refunded", (await sql`SELECT image_count FROM daily_usage WHERE user_id = ${b}`)[0].image_count === 0);

  // wrong user's ID: the ownership filter the routes use
  const chat = (await sql`INSERT INTO chats (user_id, title, mode) VALUES (${a}, 't', 'coach') RETURNING id`)[0].id;
  check("other user's chat id returns nothing", (await sql`SELECT id FROM chats WHERE id = ${chat} AND user_id = ${b}`).length === 0);

  // webhook
  const post = (body: string, headers: Record<string, string>) => new Request("http://app.test/api/payment/webhook", { method: "POST", body, headers });
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  check("webhook without a secret → 503", (await handleWebhook(post("{}", {}))).status === 503);
  process.env.RAZORPAY_WEBHOOK_SECRET = "test-secret";
  const once = (id: string) => firstDelivery(id, sql);
  const sig = createHmac("sha256", "test-secret").update('{"x":1}').digest("hex");
  const good = { "x-razorpay-signature": sig, "x-razorpay-event-id": "evt_1" };
  check("unsigned webhook → 401", (await handleWebhook(post('{"x":1}', {}), once)).status === 401);
  check("tampered body → 401", (await handleWebhook(post('{"x":2}', good), once)).status === 401);
  check("signed webhook → 200", (await handleWebhook(post('{"x":1}', good), once)).status === 200);
  check("replayed webhook is ignored", JSON.stringify((await handleWebhook(post('{"x":1}', good), once)).body).includes("duplicate"));

  // uploads and URLs
  const jpg = await sharp({ create: { width: 8, height: 8, channels: 3, background: "red" } }).jpeg().withExif({ IFD0: { Copyright: "secret" } }).toBuffer();
  const cleaned = await cleanImage(jpg);
  check("real JPEG accepted, metadata removed", !!cleaned && !(await sharp(cleaned.buf).metadata()).exif);
  check("fake file (PNG header only) rejected", (await cleanImage(Buffer.from("\x89PNG\r\n\x1a\nnot an image"))) === null);
  check("SVG rejected", (await cleanImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'))) === null);
  check("oversized upload rejected by length", tooLarge(req("/api/upload", { headers: { "content-length": "99000000" } }), 8 * 1024 * 1024));
  check("foreign image URL rejected", !isAllowedImageUrl("https://evil.example/x.png"));

  // bot check
  delete process.env.TURNSTILE_SECRET_KEY;
  check("bot check off without a key", await humanCheck(undefined, "ip"));
  process.env.TURNSTILE_SECRET_KEY = "test";
  const reply = (success: boolean) => (async () => new Response(JSON.stringify({ success }))) as unknown as typeof fetch;
  check("missing token refused", !(await humanCheck("", "ip", reply(true))));
  check("reused/expired token refused", !(await humanCheck("t", "ip", reply(false))));
  check("valid token accepted", await humanCheck("t", "ip", reply(true)));

  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
