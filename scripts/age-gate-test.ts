/**
 * Age gate and consented event logging. In-memory Postgres (PGlite); no network, no real database.
 *   npx tsx scripts/age-gate-test.ts
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { ageBand, ageToken, validAgeToken, mayCreateAccount, AGE_OK_COOKIE, AGE_BLOCK_COOKIE } from "../lib/age";
import { restriction } from "../lib/access";
import { recordAge } from "../lib/account-age";
import { logEvent } from "../lib/events";
import { crossSite, ruleFor } from "../lib/api-guard";

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failed++;
};

(async () => {
  process.env.AUTH_SECRET = "test-secret";
  const now = new Date("2026-12-04T06:00:00Z");
  check("18th birthday today is adult", ageBand("2008-12-04", now) === "18_plus");
  check("one day short of 18 is not", ageBand("2008-12-05", now) === "16_17");
  check("16th birthday today", ageBand("2010-12-04", now) === "16_17");
  check("one day short of 16", ageBand("2010-12-05", now) === "under_16");
  check("birthday follows the date in India", ageBand("2008-12-05", new Date("2026-12-04T19:00:00Z")) === "18_plus");
  for (const bad of ["", "2008-02-30", "2027-01-01", "1800-01-01", "04/12/2000", 20000101]) {
    check(`rejects ${JSON.stringify(bad)}`, ageBand(bad, now) === null);
  }

  check("today (empty phone picker) is not an answer", ageBand("2026-12-04", now) === null);
  check("an age under 5 is not an answer", ageBand("2022-01-01", now) === null);

  const token = await ageToken();
  check("fresh token accepted", await validAgeToken(token));
  check("tampered token refused", !(await validAgeToken(`${Number(token.split(".")[0]) + 1}.${token.split(".")[1]}`)));
  check("expired token refused", !(await validAgeToken(token, Date.now() + 31 * 60_000)));
  check("no token refused", !(await validAgeToken(undefined)));
  const jar = (c: Record<string, string>) => ({ get: (n: string) => (n in c ? { value: c[n] } : undefined) });
  check("sign-up allowed with a pass", await mayCreateAccount(jar({ [AGE_OK_COOKIE]: token })));
  check("a refusal beats a pass", !(await mayCreateAccount(jar({ [AGE_OK_COOKIE]: token, [AGE_BLOCK_COOKIE]: "1" }))));
  check("forged pass refused", !(await mayCreateAccount(jar({ [AGE_OK_COOKIE]: "9999999999999.abc" }))));

  check("age question is rate limited", ruleFor("POST", "/api/auth/age").max === 20);
  check("age question refuses other sites", crossSite(new Request("http://app.test/api/auth/age", { method: "POST", headers: { host: "app.test", origin: "https://evil.example" } }), "/api/auth/age"));

  check("unchecked account refused", restriction({ age_band: null, status: "active" }) === "age");
  check("missing columns refused", restriction({}) === "age");
  check("suspended adult refused", restriction({ age_band: "18_plus", status: "suspended" }) === "suspended");
  check("pending consent refused", restriction({ age_band: "16_17", status: "pending_consent" }) === "suspended");
  check("active adult allowed", restriction({ age_band: "18_plus", status: "active" }) === null);

  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec("CREATE TYPE plan_t AS ENUM ('free','starter','pro'); CREATE TYPE credit_txn_t AS ENUM ('purchase','use','bonus','refund');");
  await db.exec(readFileSync("lib/schema.sql", "utf8"));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sql: any = async (s: TemplateStringsArray, ...v: unknown[]) =>
    (await db.query(s.reduce((q, part, i) => q + "$" + i + part), v)).rows;
  const user = async (email: string) => (await sql`INSERT INTO users (email) VALUES (${email}) RETURNING id`)[0].id as string;
  const row = async (id: string) => (await sql`SELECT * FROM users WHERE id = ${id}`)[0];
  const events = async (id: string) => (await sql`SELECT type FROM events WHERE user_id = ${id}`).length;

  const adult = await user("adult@test.invalid");
  const teen = await user("teen@test.invalid");
  await logEvent(adult, "login", undefined, { consented: true, sql });
  check("no event before the age is known", (await events(adult)) === 0);

  await recordAge(adult, "18_plus", sql);
  await recordAge(teen, "16_17", sql);
  check("adult stays active", restriction(await row(adult)) === null);
  const t = await row(teen);
  check("under-18 account suspended, not deleted", t.status === "suspended" && t.status_reason === "under_18");
  await recordAge(teen, "18_plus", sql);
  check("age cannot be answered twice", (await row(teen)).age_band === "16_17");

  await logEvent(adult, "login", undefined, { consented: false, sql });
  await logEvent(adult, "login", undefined, { sql }); // outside a request: no cookie
  check("no event without consent", (await events(adult)) === 0);
  await logEvent(adult, "login", undefined, { consented: true, sql });
  check("event saved with consent", (await events(adult)) === 1);
  await logEvent(teen, "login", undefined, { consented: true, sql });
  check("no behaviour event for an under-18 account", (await events(teen)) === 0);
  await logEvent(teen, "admin_denied", undefined, { consented: false, sql });
  check("admin access record kept", (await events(teen)) === 1);

  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
