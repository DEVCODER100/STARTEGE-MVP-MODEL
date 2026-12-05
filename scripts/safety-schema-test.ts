/**
 * Safety migration checks. In-memory Postgres (PGlite); no network, no real database.
 *   npx tsx scripts/safety-schema-test.ts
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { deleteAccount } from "../lib/account";

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failed++;
};

const schema = readFileSync("lib/schema.sql", "utf8");
const migration = readFileSync("scripts/sql/safety.sql", "utf8");
const before = schema.split("-- AGE AND CONTENT SAFETY")[0]; // the database as it is today

async function open(ddl: string) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec("CREATE TYPE plan_t AS ENUM ('free','starter','pro'); CREATE TYPE credit_txn_t AS ENUM ('purchase','use','bonus','refund');");
  await db.exec(ddl);
  return db;
}
const columns = async (db: PGlite) =>
  JSON.stringify(
    (await db.query(
      `SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns
       WHERE table_schema = 'public' ORDER BY table_name, column_name`
    )).rows
  );

(async () => {
  const db = await open(before);
  await db.exec("INSERT INTO users (email) VALUES ('old@test.invalid')");
  await db.exec(migration);
  await db.exec(migration);
  check("migration runs twice", true);

  const old = (await db.query<{ id: string; age_band: string | null; status: string }>("SELECT * FROM users")).rows[0];
  check("existing user is 'not asked', not assumed adult", old.age_band === null);
  check("existing user stays active", old.status === "active");
  check("upgraded database matches a fresh one", (await columns(db)) === (await columns(await open(schema))));

  const rejects = (q: string) => db.query(q).then(() => false, () => true);
  check("unknown age band refused", await rejects("UPDATE users SET age_band = 'adult'"));
  check("unknown status refused", await rejects("UPDATE users SET status = 'ok'"));

  await db.query("INSERT INTO policy_acceptances (user_id, document, version, method) VALUES ($1,'terms','1','signup')", [old.id]);
  await db.query("INSERT INTO moderation_events (user_id, kind, stage, category) VALUES ($1,'violation','text','sexual')", [old.id]);
  await db.query("INSERT INTO content_reports (user_id, image_url, reason) VALUES ($1,'/generated/x.jpg','other')", [old.id]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sql: any = async (s: TemplateStringsArray, ...v: unknown[]) =>
    (await db.query(s.reduce((q, part, i) => q + "$" + i + part), v)).rows;
  await deleteAccount(old.id, sql, async () => {});
  for (const t of ["users", "policy_acceptances", "moderation_events", "content_reports"]) {
    check(`account deletion clears ${t}`, (await db.query(`SELECT 1 FROM ${t}`)).rows.length === 0);
  }

  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
})();
