// Starts the production build with dummy settings, probes it over HTTP, load-tests it, stops it.
//   npx next build && node scripts/runtime-check.mjs
import { execSync, spawn } from "node:child_process";

const base = "http://localhost:3999";
const server = spawn("node", ["scripts/local-prod.mjs"], { stdio: ["ignore", "ignore", "ignore"] });
const stop = () => {
  if (process.platform === "win32") {
    try { execSync(`taskkill /pid ${server.pid} /t /f`, { stdio: "ignore" }); } catch { /* already gone */ }
  } else server.kill();
};

let failed = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`);
  if (!ok) failed++;
};
const call = (path, init = {}) => fetch(base + path, { redirect: "manual", ...init });

try {
  for (let i = 0; ; i++) {
    try { await call("/pricing"); break; } catch (e) { if (i > 60) throw e; await new Promise((r) => setTimeout(r, 500)); }
  }
  for (const [method, path] of [["GET", "/api/chats"], ["GET", "/api/brand"], ["POST", "/api/chat"], ["POST", "/api/image/studio"], ["POST", "/api/upload"]]) {
    const r = await call(path, { method, headers: { "x-real-ip": "9.9.9.1" } });
    check(`no login: ${method} ${path} → 401`, r.status === 401, `(got ${r.status})`);
  }
  for (const path of ["/dashboard", "/admin", "/library"]) {
    const r = await call(path);
    check(`no login: ${path} redirects to login`, r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes("/login"), `(got ${r.status})`);
  }
  const cross = await call("/api/chats", { method: "POST", headers: { origin: "https://evil.example" } });
  check("cross-site POST → 403", cross.status === 403, `(got ${cross.status})`);
  const codes = [];
  for (let i = 0; i < 8; i++) {
    codes.push((await call("/api/auth/register", { method: "POST", headers: { "x-real-ip": "9.9.9.2" }, body: "{}" })).status);
  }
  check("rapid signups from one address get 429", codes.includes(429), codes.join(","));
  const bad = await call("/api/auth/register", { method: "POST", headers: { "x-real-ip": "9.9.9.3", "content-type": "application/json" }, body: JSON.stringify({ email: "x", password: " " }) });
  check("bad input → 400", bad.status === 400, `(got ${bad.status})`);
  const hook = await call("/api/payment/webhook", { method: "POST", body: "{}" });
  check("fake webhook refused", hook.status === 503 || hook.status === 401, `(got ${hook.status})`);
  const health = await call("/api/health");
  const body = await health.text();
  check("health reports down without leaking detail", health.status === 503 && body === '{"ok":false}', body);
  const missing = await call("/no-such-page");
  check("unknown page → custom 404", missing.status === 404 && (await missing.text()).includes("Stratège"));
  const home = await call("/");
  for (const h of ["content-security-policy-report-only", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy"]) {
    check(`header ${h}`, home.headers.has(h));
  }
  const api = await call("/api/chats");
  check("API responses are not cached", (api.headers.get("cache-control") ?? "").includes("no-store"), api.headers.get("cache-control"));
  const csrf = await call("/api/auth/csrf", { headers: { "x-forwarded-proto": "https" } });
  const cookie = csrf.headers.get("set-cookie") ?? "";
  check("auth cookie is HttpOnly, Secure, SameSite", /HttpOnly/i.test(cookie) && /Secure/i.test(cookie) && /SameSite/i.test(cookie));

  console.log("\nLoad test (local, no database):");
  execSync("node scripts/load-test.mjs 50 500", { stdio: "inherit" });
} finally {
  stop();
}
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
