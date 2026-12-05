// Applies scripts/sql/safety.sql. Additive and safe to re-run.
// Deliberately ignores .env.local: you must name the target database yourself.
//   PowerShell:  $env:MIGRATE_DATABASE_URL = "<Neon BRANCH connection string>"
//                npm run db:migrate:safety
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const url = process.env.MIGRATE_DATABASE_URL;
if (!url) {
  console.error("Set MIGRATE_DATABASE_URL to the database you want to change (a Neon branch first).");
  process.exit(1);
}
console.log(`Target host: ${new URL(url).hostname}`);

const sql = neon(url);
const statements = readFileSync(new URL("./sql/safety.sql", import.meta.url), "utf8")
  .split("\n")
  .filter((line) => !/^\s*--/.test(line))
  .join("\n")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);

for (const statement of statements) await sql.query(statement);
console.log(`${statements.length} statements OK`);

const [counts] = await sql`
  SELECT count(*)::int AS users,
         count(*) FILTER (WHERE age_band IS NULL)::int AS age_not_asked,
         count(*) FILTER (WHERE status = 'active')::int AS active
  FROM users`;
console.log(counts);
