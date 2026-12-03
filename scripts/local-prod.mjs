// Runs the production build locally with dummy settings: no real database or provider is reachable.
import { spawn } from "node:child_process";

const env = {
  ...process.env,
  DATABASE_URL: "postgresql://nobody:none@db.invalid/none",
  AUTH_SECRET: "local-test-secret-not-used-anywhere",
  AUTH_TRUST_HOST: "true",
  OPENROUTER_API_KEY: "",
  IDEOGRAM_API_KEY: "",
  BLOB_READ_WRITE_TOKEN: "",
};
spawn("npx", ["next", "start", "-p", "3999"], { env, stdio: "inherit", shell: true });
