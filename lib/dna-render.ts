import fs from "fs";
import { assertPublicUrl } from "./net-guard";

// ─────────────────────────────────────────────────────────────────────────────
// Headless-browser reader for JS-only sites (single-page apps that return an empty
// shell, e.g. physicswallah.com). It is used ONLY when the plain request returned
// 200 with nothing readable. It never retries or works around a block: if the page
// answers 401/403/429 the result is `blocked` and the caller asks the founder for a
// logo / screenshot / chips instead.
//
// Browser: a local Chrome (CHROME_PATH or a common install location), or a remote
// browser via RENDER_WS_ENDPOINT (e.g. a hosted browser service). On a serverless
// host with neither, `ok:false` is returned and the rescue path is offered.
// ─────────────────────────────────────────────────────────────────────────────

export interface ComputedElement {
  role: "header" | "button" | "h1" | "h2" | "link";
  bg: string;
  color: string;
  font: string;
  text: string;
}
export interface RenderResult {
  ok: boolean;
  blocked?: boolean;
  status?: number;
  finalUrl?: string;
  html?: string;
  screenshot?: Buffer; // above-the-fold, JPEG
  bodyBg?: string;
  bodyText?: string;
  elements?: ComputedElement[];
  error?: string;
}

const CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

export function chromePath(): string | null {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  return CANDIDATES.find((p) => fs.existsSync(p)) ?? null;
}

export function rendererAvailable(): boolean {
  return !!process.env.RENDER_WS_ENDPOINT || !!chromePath();
}

// Public http(s) only; data:/blob: carry no network request.
export async function isRequestAllowed(url: string): Promise<boolean> {
  if (/^(data|blob):/i.test(url)) return true;
  try {
    await assertPublicUrl(url);
    return true;
  } catch {
    return false;
  }
}

export async function renderPage(url: string, timeoutMs = 25000): Promise<RenderResult> {
  let browser: import("puppeteer-core").Browser | null = null;
  try {
    await assertPublicUrl(url);
    const puppeteer = (await import("puppeteer-core")).default;
    if (process.env.RENDER_WS_ENDPOINT) {
      browser = await puppeteer.connect({ browserWSEndpoint: process.env.RENDER_WS_ENDPOINT });
    } else {
      const exe = chromePath();
      if (!exe) return { ok: false, error: "no headless browser available on this host" };
      // The sandbox stays ON: we load untrusted pages. CHROME_NO_SANDBOX=1 only for a
      // container that is itself the isolation boundary.
      const args = ["--disable-gpu", ...(process.env.CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : [])];
      browser = await puppeteer.launch({ executablePath: exe, headless: true, args });
    }
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    // SSRF guard for EVERY request the page makes (navigation, redirects, sub-resources).
    // Request interception does not see WebSockets or service workers, so both are off.
    await page.setBypassServiceWorker(true);
    // tsx/esbuild wraps named functions in a `__name` helper that doesn't exist in the page;
    // without this shim every page.evaluate below throws when run from a script.
    await page.evaluateOnNewDocument("window.__name = window.__name || function (f) { return f; };");
    await page.evaluateOnNewDocument(() => {
      for (const k of ["WebSocket", "WebTransport", "RTCPeerConnection", "Worker", "SharedWorker"]) {
        Object.defineProperty(window, k, { value: undefined, configurable: false });
      }
    });
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      void isRequestAllowed(req.url()).then((ok) => (ok ? req.continue() : req.abort("blockedbyclient"))).catch(() => undefined);
    });
    const res = await page.goto(url, { waitUntil: "networkidle2", timeout: timeoutMs });
    const status = res?.status() ?? 0;
    if ([401, 403, 429].includes(status)) return { ok: false, blocked: true, status, error: `HTTP ${status}` };
    await new Promise((r) => setTimeout(r, 1500)); // let hydration finish
    // Hero carousels lazy-load: nudge the page and wait (bounded) for the first images to finish.
    await page.evaluate(() => window.scrollBy(0, 200)).catch(() => undefined);
    await page
      .waitForFunction(() => Array.from(document.images).slice(0, 6).every((i) => i.complete), { timeout: 6000 })
      .catch(() => undefined);
    await new Promise((r) => setTimeout(r, 2500));
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);

    const info = await page.evaluate(() => {
      const cs = (el: Element) => getComputedStyle(el);
      const pick = (sel: string, role: string, n: number) =>
        Array.from(document.querySelectorAll(sel)).slice(0, n).map((el) => {
          const s = cs(el);
          return { role, bg: s.backgroundColor, color: s.color, font: s.fontFamily, text: (el.textContent || "").trim().slice(0, 40) };
        });
      const body = cs(document.body), html = cs(document.documentElement);
      const bg = body.backgroundColor && body.backgroundColor !== "rgba(0, 0, 0, 0)" ? body.backgroundColor : html.backgroundColor;
      return {
        bodyBg: bg,
        bodyText: body.color,
        elements: [
          ...pick("header, nav", "header", 2),
          ...pick("button, a[class*=btn], a[class*=button], [class*=cta], input[type=submit]", "button", 8),
          ...pick("h1", "h1", 1),
          ...pick("h2", "h2", 2),
          ...pick("a", "link", 6),
        ],
      };
    });
    const shot = Buffer.from(await page.screenshot({ type: "jpeg", quality: 70 }));
    const html = await page.content();
    return { ok: true, status, finalUrl: page.url(), html, screenshot: shot, ...info } as RenderResult;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 160) : String(e) };
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
  }
}
