/**
 * READ-ONLY audit: runs the EXISTING scraper (lib/scraper.ts) on a list of URLs and,
 * separately, probes what an extended extractor could see (fonts, CSS colours,
 * light/dark) with plain GETs. No images, no DB writes.
 *   npx tsx scripts/scrape-audit.ts
 */
import fs from "fs";
import path from "path";
import { scrapeWebsite } from "../lib/scraper";
import { safeFetch } from "../lib/net-guard";

const URLS: Record<string, string> = {
  Razer: "razer.com",
  Nike: "nike.com",
  Tanishq: "tanishq.com",
  Minimalist: "beminimalist.co",
  "Sleepy Owl": "sleepyowl.co",
  Wakefit: "wakefit.co",
  PhysicsWallah: "physicswallah.com",
  "Royal Enfield": "royalenfield.com",
};

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36";
const hexRe = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g;
const norm = (h: string) => { h = h.toUpperCase(); return h.length === 4 ? "#" + h.slice(1).split("").map((c) => c + c).join("") : h; };
function sat(h: string) { const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; }
function lum(h: string) { const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }

async function get(url: string, ms = 12000): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
  try {
    const res = await safeFetch(url, { headers: { "User-Agent": UA, Accept: "text/html,text/css,*/*", "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(ms) });
    const text = (await res.text()).slice(0, 1_500_000);
    return { ok: res.ok, status: res.status, text, finalUrl: res.url || url };
  } catch (e) {
    return { ok: false, status: 0, text: "", finalUrl: url + " (" + (e instanceof Error ? e.message.slice(0, 80) : "error") + ")" };
  }
}

async function probe(raw: string) {
  const url = /^https?:/.test(raw) ? raw : `https://${raw}`;
  const page = await get(url);
  const out: Record<string, unknown> = { fetch: { ok: page.ok, status: page.status, finalUrl: page.finalUrl, bytes: page.text.length } };
  if (!page.text) return out;
  const html = page.text;
  const themeColor = html.match(/<meta[^>]+name=["'](?:theme-color|msapplication-TileColor)["'][^>]*content=["']([^"']+)["']/i)?.[1] ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*name=["']theme-color["']/i)?.[1];
  // linked stylesheets (max 4) + inline style
  const links = Array.from(html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi)).map((m) => m[0].match(/href=["']([^"']+)["']/i)?.[1]).filter(Boolean) as string[];
  let css = Array.from(html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)).map((m) => m[1]).join("\n");
  let cssFetched = 0;
  for (const l of links.slice(0, 4)) {
    try { const u = new URL(l, page.finalUrl).toString(); const r = await get(u, 10000); if (r.ok) { css += "\n" + r.text.slice(0, 600_000); cssFetched++; } } catch { /* skip */ }
  }
  const vars = Array.from(css.matchAll(/--([a-z0-9-]*(?:primary|brand|accent|main|theme|cta|button)[a-z0-9-]*)\s*:\s*(#[0-9a-fA-F]{3,6})\b/gi)).slice(0, 8).map((m) => `--${m[1]}: ${norm(m[2])}`);
  const counts = new Map<string, number>();
  for (const m of Array.from(css.matchAll(hexRe))) { const h = norm(m[0]); counts.set(h, (counts.get(h) ?? 0) + 1); }
  const vivid = Array.from(counts.entries()).filter(([h]) => sat(h) > 0.35 && lum(h) > 0.12 && lum(h) < 0.9).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([h, n]) => `${h}×${n}`);
  const neutrals = Array.from(counts.entries()).filter(([h]) => sat(h) <= 0.15).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h, n]) => `${h}×${n}`);
  const fonts = Array.from(new Set(Array.from((css + html).matchAll(/font-family\s*:\s*([^;}{]+)/gi)).map((m) => m[1].split(",")[0].replace(/["']/g, "").trim()).filter((f) => f && !/^(inherit|initial|sans-serif|serif|system-ui|-apple-system|var\()/i.test(f) && f.length < 40))).slice(0, 6);
  const gfonts = Array.from(html.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^"'&]+)/gi)).map((m) => decodeURIComponent(m[1]).replace(/\+/g, " ")).slice(0, 3);
  const bodyBg = css.match(/body\s*\{[^}]*background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6}|white|black)/i)?.[1];
  const imgs = Array.from(html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)).map((m) => m[1]).filter((s) => !/\.svg|sprite|icon|pixel|tracking/i.test(s)).slice(0, 3);
  const logoCand = html.match(/<link[^>]+rel=["'](?:apple-touch-icon|icon)["'][^>]*href=["']([^"']+)["']/i)?.[1];
  const jsHeavy = (html.match(/<script/gi) ?? []).length;
  Object.assign(out, { themeColor, cssVars: vars, vividCss: vivid, neutralCss: neutrals, cssFilesFetched: `${cssFetched}/${Math.min(4, links.length)}`, fonts, googleFonts: gfonts, bodyBg, sampleImages: imgs, iconLink: logoCand, scriptTags: jsHeavy, htmlTitle: html.match(/<title[^>]*>([^<]*)/i)?.[1]?.trim().slice(0, 90) });
  return out;
}

(async () => {
  const results: Record<string, unknown> = {};
  for (const [name, u] of Object.entries(URLS)) {
    const t0 = Date.now();
    let existing: unknown;
    try { existing = await scrapeWebsite(u); } catch (e) { existing = { error: e instanceof Error ? e.message : String(e) }; }
    const ext = await probe(u);
    results[name] = { url: u, ms: Date.now() - t0, existingScraper: existing, extendedProbe: ext };
    console.log("done", name, Date.now() - t0, "ms");
  }
  fs.writeFileSync(path.join(process.cwd(), "benchmark", "audit", "scraper-audit.json"), JSON.stringify(results, null, 2));
})();
