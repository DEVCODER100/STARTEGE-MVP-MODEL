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
  // The server checks the age pass before it reads sign-up details.
  const badSignup = (ip, cookie = "") => call("/api/auth/register", { method: "POST", headers: { "x-real-ip": ip, "content-type": "application/json", cookie }, body: JSON.stringify({ email: "x", password: " " }) });
  const age = await call("/api/auth/age", { method: "POST", headers: { "x-real-ip": "9.9.9.3", "content-type": "application/json" }, body: JSON.stringify({ dob: "1990-01-01" }) });
  const pass = (age.headers.get("set-cookie") ?? "").match(/stratege\.age_ok=[^;]+/)?.[0];
  check("adult date of birth gets an age pass", age.status === 200 && Boolean(pass), `(got ${age.status})`);
  const bad = await badSignup("9.9.9.3", pass);
  check("bad input with a valid age pass → 400", bad.status === 400, `(got ${bad.status})`);
  const noPass = await badSignup("9.9.9.9");
  check("sign-up without an age pass → 403", noPass.status === 403 && (await noPass.json()).ageRequired === true, `(got ${noPass.status})`);
  const forged = await badSignup("9.9.9.10", `stratege.age_ok=${Date.now() + 60_000}.${"0".repeat(64)}`);
  check("sign-up with a forged age pass → 403", forged.status === 403 && (await forged.json()).ageRequired === true, `(got ${forged.status})`);
  const noLogin = await call("/api/account", { method: "DELETE", headers: { "x-real-ip": "9.9.9.4" } });
  check("account deletion needs login", noLogin.status === 401, `(got ${noLogin.status})`);
  const msg = (body, ip) => call("/api/contact", { method: "POST", headers: { "x-real-ip": ip, "content-type": "application/json" }, body: JSON.stringify(body) });
  const good = { name: "Test", email: "t@example.com", message: "A long enough test message." };
  check("contact: bad input → 400", (await msg({ name: "" }, "9.9.9.5")).status === 400);
  check("contact: never claims delivery when not connected", (await msg(good, "9.9.9.6")).status === 503);
  check("contact: trap field is dropped", (await msg({ ...good, website: "spam" }, "9.9.9.7")).status === 200);
  const many = [];
  for (let i = 0; i < 7; i++) many.push((await msg(good, "9.9.9.8")).status);
  check("contact: rate limited", many.includes(429), many.join(","));
  for (const p of ["/robots.txt", "/sitemap.xml", "/og.png", "/contact", "/privacy", "/terms", "/refunds", "/cookies"]) {
    check(`${p} → 200`, (await call(p)).status === 200);
  }
  const titles = new Set();
  for (const p of ["/", "/pricing", "/signup", "/contact", "/login", "/privacy"]) {
    const html = await (await call(p)).text();
    titles.add(html.match(/<title>([^<]*)/)?.[1]);
    check(`${p}: one h1, canonical, og:image`, (html.match(/<h1[ >]/g) || []).length === 1 && html.includes('rel="canonical"') && html.includes("og:image"));
    check(`${p}: indexing`, /name="robots" content="noindex/.test(html) === ["/login", "/privacy"].includes(p));
    check(`${p}: no analytics script before consent`, !html.includes("googletagmanager.com/gtag"));
  }
  check("titles are unique", titles.size === 6);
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
