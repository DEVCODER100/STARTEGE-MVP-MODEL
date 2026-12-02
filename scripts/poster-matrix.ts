/**
 * Multi-brand poster-pipeline test (measure + report only — nothing is fixed during a run).
 *
 *   npx tsx scripts/poster-matrix.ts
 *
 * Reads benchmark/test-matrix.json, runs scenarios A, B, C for every brand through the REAL
 * path (generateFromDescription with poster mode + extras layer + vision check), and writes
 * benchmark/runs/<date>/ : images/, results.csv, results.json, sameness.csv, contact-<X>.jpg, summary.md
 *
 * Cost guard: Ideogram calls are counted (incl. vision-check retries). The run HALTS before the
 * call that would exceed IDEOGRAM_LIMIT (default 40).
 */
import fs from "fs";
import path from "path";
import { config } from "dotenv";
config({ path: path.join(process.cwd(), ".env.local"), quiet: true } as never);
process.env.POSTER_MODE = "1";

import sharp from "sharp";
import { createCanvas } from "@napi-rs/canvas";
import { generateFromDescription, generateScreenshotAd, type GeneratedAd } from "../lib/ad-imagegen";
import { runStats, IdeogramBudgetError } from "../lib/run-stats";
import { storeImage, loadImageBuffer } from "../lib/storage";
import { currencyForBrand, formatPrice } from "../lib/currency";

const LIMIT = Number(process.env.IDEOGRAM_LIMIT ?? 40);
const SCENARIOS = (process.env.SCENARIOS ?? "A,B,C").split(",");
const DATE = new Date().toISOString().slice(0, 10);
const OUT = path.join(process.cwd(), "benchmark", "runs", DATE);
const IMG = path.join(OUT, "images");
fs.mkdirSync(IMG, { recursive: true });

// Estimates only (Ideogram's price for 1792x2240 is unconfirmed; Claude cost is approximate).
const COST_IDEOGRAM = 0.03;
const COST_VISION = 0.012;
const COST_TEXT_LLM = 0.01; // parser + copy + bullets, per run

interface Brand {
  id: string; name: string; control?: boolean; screenshot?: boolean; industry: string; product: string;
  colors: string[]; tone: string; country: string; currency: string;
  offer: { price: string; oldPrice: string; discount: string; urgency: string };
  bullets: string[]; serviceAngle: string; aspect: string;
}
const matrix = JSON.parse(fs.readFileSync(path.join(process.cwd(), "benchmark", "test-matrix.json"), "utf8"));
const brands: Brand[] = matrix.brands;

// ── plain text wordmark (stand-in for an uploaded logo; no real logos) ─────────
async function wordmark(name: string): Promise<string> {
  const c = createCanvas(640, 120);
  const x = c.getContext("2d");
  x.fillStyle = "#FFFFFF";
  x.font = "700 64px Arial";
  x.textBaseline = "middle";
  x.letterSpacing = "10px";
  x.fillText(name.toUpperCase().slice(0, 14), 8, 62);
  return storeImage(c.toBuffer("image/png"), "png");
}

// ── synthetic app screenshot for the Zoho (screenshot-path) runs ───────────────
async function fakeScreenshot(): Promise<string> {
  const c = createCanvas(1600, 1000);
  const x = c.getContext("2d");
  x.fillStyle = "#F4F6FA"; x.fillRect(0, 0, 1600, 1000);
  x.fillStyle = "#1F2A44"; x.fillRect(0, 0, 220, 1000);
  x.fillStyle = "#FFFFFF"; x.fillRect(220, 0, 1380, 70);
  const cols = ["Lead", "Qualified", "Proposal", "Won"];
  cols.forEach((t, i) => {
    const cx = 260 + i * 330;
    x.fillStyle = "#E3E8F2"; x.fillRect(cx, 120, 300, 820);
    x.fillStyle = "#44506B"; x.font = "600 26px Arial"; x.fillText(t, cx + 16, 156);
    for (let k = 0; k < 4 - (i % 2); k++) { x.fillStyle = "#FFFFFF"; x.fillRect(cx + 14, 190 + k * 150, 272, 128); x.fillStyle = "#E42527"; x.fillRect(cx + 14, 190 + k * 150, 6, 128); }
  });
  return storeImage(c.toBuffer("image/png"), "png");
}

// ── per-run description + brief by scenario ───────────────────────────────────
function plan(b: Brand, sc: string, logoUrl: string) {
  const base = { aspectRatio: "4:5", logoUrl };
  if (sc === "A") {
    return {
      description: `Ad for ${b.product}. ${b.offer.discount} off, ${b.offer.urgency}.`,
      brief: {
        ...base, productSource: "named" as const, productName: b.product,
        copy: { bullets: b.bullets },
        price: b.offer.price, oldPrice: b.offer.oldPrice, discount: b.offer.discount, urgency: b.offer.urgency,
        finePrint: "T&Cs apply. While stocks last.",
      },
    };
  }
  if (sc === "B") return { description: `make an ad for ${b.name}`, brief: { ...base, productSource: "none" as const } };
  return {
    description: `Service ad for ${b.name}: ${b.serviceAngle}. Headline plus three benefits, no price.`,
    brief: { ...base, productSource: "none" as const, copy: { bullets: b.bullets } },
  };
}

interface Row {
  scenario: string; brand: string; id: string; status: string; error: string;
  preset: string; image: string; seconds: number; ideogramCalls: number; visionCalls: number; estCostUsd: number;
  visionChecked: boolean | ""; visionPass: boolean | ""; retries: number | "";
  headline: string; headlineRead: string; subhead: string; subheadRead: string;
  marginLeft: number | ""; marginRight: number | ""; marginTop: number | "";
  subheadHeightPct: number | ""; bottomZoneClear: boolean | "";
  warnings: string; droppedText: boolean; marginLt6: boolean | ""; belowMinSize: boolean | ""; wrongCurrency: boolean | "";
  layoutSig: string; meanRgb: string; accent: string; price: string; oldPrice: string;
}

async function meanRgb(buf: Buffer): Promise<[number, number, number]> {
  const { data } = await sharp(buf).resize(16, 16, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < data.length; i += 3) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
  const n = data.length / 3;
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
}

const rows: Row[] = [];
let halted = false;

async function runOne(b: Brand, sc: string, wm: string, shot: string): Promise<Row> {
  const t0 = Date.now();
  const ig0 = runStats.ideogramCalls, vc0 = runStats.visionCalls;
  const brandObj: Record<string, unknown> = {
    brand_name: b.name, product: b.industry, industry: b.industry, brand_colors: b.colors[0],
    content_style: b.tone, country: b.country, target_audience: "", usp: "",
  };
  const p = plan(b, sc, wm);
  const seed = `${b.id}:${sc}`;
  const row: Row = {
    scenario: sc, brand: b.name, id: b.id, status: "ok", error: "", preset: "", image: "", seconds: 0,
    ideogramCalls: 0, visionCalls: 0, estCostUsd: 0, visionChecked: "", visionPass: "", retries: "",
    headline: "", headlineRead: "", subhead: "", subheadRead: "", marginLeft: "", marginRight: "", marginTop: "",
    subheadHeightPct: "", bottomZoneClear: "", warnings: "", droppedText: false, marginLt6: "", belowMinSize: "",
    wrongCurrency: "", layoutSig: "", meanRgb: "", accent: "", price: "", oldPrice: "",
  };
  try {
    let res: GeneratedAd;
    if (b.screenshot) {
      res = await generateScreenshotAd(brandObj, { description: p.description, screenshotUrl: shot, frameType: "browser" }, seed);
      row.preset = "screenshot";
      row.visionChecked = "";
      row.warnings = "screenshot path: text drawn by Sharp (no vision check)";
    } else {
      res = await generateFromDescription(brandObj, { description: p.description, poster: true, brief: p.brief }, seed);
      const lv = res.debug.levers as Record<string, unknown>;
      const v = lv.verification as import("../lib/poster-verify").PosterVerification | undefined;
      row.preset = String(lv.preset ?? "");
      row.retries = Math.max(0, Number(lv.attempts ?? 1) - 1);
      if (v) {
        row.visionChecked = v.checked;
        row.visionPass = v.checked ? v.ok : "";
        row.headlineRead = v.headlineRead ?? "";
        row.subheadRead = v.subheadRead ?? "";
        row.marginLeft = v.margins?.left ?? "";
        row.marginRight = v.margins?.right ?? "";
        row.marginTop = v.margins?.top ?? "";
        row.marginLt6 = v.checked ? v.marginOk === false : "";
        row.subheadHeightPct = v.subheadHeightPct ?? "";
        row.belowMinSize = v.subheadHeightPct !== undefined ? v.subheadHeightPct < 2.5 : "";
        row.bottomZoneClear = v.bottomZoneClear ?? "";
      }
      const w = (lv.warnings as string[] | undefined) ?? [];
      const vi = v?.issues ?? [];
      row.warnings = [...w, ...vi].join(" | ");
      row.droppedText = [...w].some((x) => /does not fit|truncated|capped|ignored|could not be read/i.test(x));
      row.accent = String(lv.accent ?? "");
      const ps = res.posterState;
      row.price = ps?.extras.price ?? "";
      row.oldPrice = ps?.extras.oldPrice ?? "";
      row.layoutSig = `${row.preset}|${(lv.layout as { bullets?: string; main?: string } | undefined)?.bullets}|${(lv.layout as { main?: string } | undefined)?.main}|${ps?.extras.price ? "price" : "noprice"}`;
      if (sc === "A") {
        const cur = currencyForBrand(brandObj);
        const expP = formatPrice(b.offer.price, cur), expO = formatPrice(b.offer.oldPrice, cur);
        row.wrongCurrency = !(ps?.extras.price === expP && ps?.extras.oldPrice === expO);
      }
    }
    row.headline = res.copy.headline;
    row.subhead = res.copy.subhead;
    const buf = await loadImageBuffer(res.url);
    row.image = path.join("images", `${sc}-${b.id}.jpg`);
    fs.writeFileSync(path.join(OUT, row.image), buf);
    row.meanRgb = (await meanRgb(buf)).join(",");
    if (res.fallback) row.status = "placeholder (no Ideogram image)";
  } catch (e) {
    if (e instanceof IdeogramBudgetError) { row.status = "halted: budget"; halted = true; }
    else { row.status = "error"; row.error = e instanceof Error ? e.message.slice(0, 300) : String(e); }
  }
  row.seconds = Math.round((Date.now() - t0) / 100) / 10;
  row.ideogramCalls = runStats.ideogramCalls - ig0;
  row.visionCalls = runStats.visionCalls - vc0;
  row.estCostUsd = Math.round((row.ideogramCalls * COST_IDEOGRAM + row.visionCalls * COST_VISION + (b.screenshot ? 0.012 : COST_TEXT_LLM)) * 1000) / 1000;
  return row;
}

// ── contact sheet per scenario ───────────────────────────────────────────────
async function contactSheet(sc: string) {
  const COLS = 5, CW = 340, CH = 425, LAB = 64, G = 14, HEAD = 56;
  const list = brands.map((b) => ({ b, r: rows.find((x) => x.scenario === sc && x.id === b.id) }));
  const rowsN = Math.ceil(list.length / COLS);
  const W = G + COLS * (CW + G), H = HEAD + rowsN * (CH + LAB + G) + G;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const svg = (w: number, h: number, lines: { t: string; y: number; s: number; f: string; wt?: number }[]) =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${lines.map((l) => `<text x="6" y="${l.y}" font-family="Arial" font-size="${l.s}" font-weight="${l.wt ?? 700}" fill="${l.f}">${esc(l.t)}</text>`).join("")}</svg>`);
  const comp: sharp.OverlayOptions[] = [
    { input: svg(W, HEAD, [{ t: `Scenario ${sc}: ${matrix.scenarios[sc]}`, y: 36, s: 24, f: "#171713" }]), left: G, top: 0 },
  ];
  for (let i = 0; i < list.length; i++) {
    const { b, r } = list[i];
    const x = G + (i % COLS) * (CW + G), y = HEAD + Math.floor(i / COLS) * (CH + LAB + G);
    let tag = "NOT RUN", col = "#8a8a8a";
    if (r) {
      if (r.status !== "ok") { tag = r.status.toUpperCase().slice(0, 22); col = "#b42318"; }
      else if (r.visionPass === true) { tag = `PASS${r.retries ? ` (${r.retries} retry)` : ""}`; col = "#067647"; }
      else if (r.visionPass === false) { tag = `FAIL${r.retries ? ` (${r.retries} retries)` : ""}`; col = "#b42318"; }
      else { tag = b.screenshot ? "SHARP TEXT" : "UNVERIFIED"; col = "#b54708"; }
    }
    comp.push({ input: svg(CW, LAB, [
      { t: b.name, y: 24, s: 20, f: "#171713" },
      { t: `${r?.preset || "-"} · ${tag}`, y: 46, s: 15, f: col },
    ]), left: x, top: y });
    if (r && r.image && r.status === "ok") {
      const img = await sharp(path.join(OUT, r.image)).resize(CW, CH, { fit: b.screenshot ? "contain" : "cover", background: "#dddddd" }).jpeg({ quality: 88 }).toBuffer();
      comp.push({ input: img, left: x, top: y + LAB });
    } else {
      comp.push({ input: await sharp({ create: { width: CW, height: CH, channels: 3, background: "#e4e4e4" } }).jpeg().toBuffer(), left: x, top: y + LAB });
    }
  }
  await sharp({ create: { width: W, height: H, channels: 3, background: "#F5F1E8" } }).composite(comp).jpeg({ quality: 88 }).toFile(path.join(OUT, `contact-${sc}.jpg`));
}

// ── sameness check ───────────────────────────────────────────────────────────
function rgbDist(a: string, b: string): number {
  const x = a.split(",").map(Number), y = b.split(",").map(Number);
  return Math.round(Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]));
}
function sameness(): string[] {
  const out = ["scenario,brand_a,brand_b,preset_a,preset_b,same_preset,colour_distance,same_layout,flag,reason"];
  for (const sc of SCENARIOS) {
    const rs = rows.filter((r) => r.scenario === sc && r.status === "ok" && r.meanRgb && r.preset !== "screenshot");
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      const samePreset = a.preset === b.preset;
      const d = rgbDist(a.meanRgb, b.meanRgb);
      const sameLayout = a.layoutSig === b.layoutSig;
      const reasons: string[] = [];
      if (samePreset && d < 70) reasons.push("same preset + similar dominant colour");
      if (d < 35) reasons.push("near-identical dominant colour");
      if (sameLayout && d < 90) reasons.push("same layout + close colour");
      if (reasons.length) out.push([sc, a.brand, b.brand, a.preset, b.preset, samePreset, d, sameLayout, "SIMILAR", reasons.join("; ")].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
    }
  }
  return out;
}

const csv = (rs: Row[]) => {
  const cols = Object.keys(rs[0] ?? {}) as (keyof Row)[];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [cols.join(","), ...rs.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
};

(async () => {
  runStats.ideogramLimit = LIMIT;
  const shot = await fakeScreenshot();
  const wms: Record<string, string> = {};
  for (const b of brands) wms[b.id] = await wordmark(b.name);

  outer: for (const sc of SCENARIOS) {
    for (const b of brands) {
      if (halted) break outer;
      const r = await runOne(b, sc, wms[b.id], shot);
      rows.push(r);
      console.log(`[${sc}] ${b.name.padEnd(18)} ${r.status.padEnd(14)} preset=${r.preset || "-"} vision=${r.visionPass === "" ? "n/a" : r.visionPass ? "PASS" : "FAIL"} retries=${r.retries} ideogram=${r.ideogramCalls} (total ${runStats.ideogramCalls}/${LIMIT}) ${r.seconds}s ~$${r.estCostUsd}`);
      fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(rows, null, 2));
      fs.writeFileSync(path.join(OUT, "results.csv"), csv(rows));
    }
  }
  for (const sc of SCENARIOS) await contactSheet(sc);
  fs.writeFileSync(path.join(OUT, "sameness.csv"), sameness().join("\n"));
  const dist: Record<string, number> = {};
  for (const r of rows) if (r.preset && r.preset !== "screenshot") dist[r.preset] = (dist[r.preset] ?? 0) + 1;
  const total = {
    runs: rows.length, ideogramCalls: runStats.ideogramCalls, visionCalls: runStats.visionCalls,
    estCostUsd: Math.round(rows.reduce((a, r) => a + r.estCostUsd, 0) * 100) / 100,
    halted, presetDistribution: dist,
  };
  fs.writeFileSync(path.join(OUT, "totals.json"), JSON.stringify(total, null, 2));
  console.log("DONE", JSON.stringify(total));
})();
