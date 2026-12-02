// Adds Brand DNA storage to brand_profiles. Additive + idempotent.
//   node scripts/db-migrate-dna.mjs        (loads DATABASE_URL from .env.local)
// NOT run automatically — it changes the live schema. Run it deliberately.
import { config } from "dotenv";
import { neon } from "@neondatabase/serverless";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL);

await sql`ALTER TABLE brand_profiles ADD COLUMN IF NOT EXISTS visual_dna jsonb`;
await sql`ALTER TABLE brand_profiles ADD COLUMN IF NOT EXISTS visual_dna_confirmed_at timestamptz`;
console.log("brand_profiles.visual_dna + visual_dna_confirmed_at ready");
