/**
 * Brand DNA extraction test — NO Ideogram calls (Claude vision only, ~1 call per source).
 *
 *   npx tsx scripts/dna-test.ts
 *
 * For every URL in benchmark/dna-urls.json it runs four SOURCES and scores each against
 * benchmark/dna-truth.json by CIEDE2000 (match < 15):
 *   scrape — plain HTML + CSS + vision, no browser
 *   render — forced headless render + vision (never bypasses a block)
 *   logo   — palette from the site's own logo file (stand-in for a founder upload)
 *   chips  — the two-quick-questions path (assumed palette; judged on category + light/dark)
 * Pass = extracted PRIMARY within ΔE 15 of a truth brand colour AND light/dark correct
 * (logo/chips have no site background, so logo is judged on the primary alone).
 * Output: benchmark/audit/dna-test-results.json, dna-test-results.csv, dna-test-report.md
 */
import fs from "fs";
import path from "path";
import { config } from "dotenv";
config({ path: path.join(process.cwd(), ".env.local"), quiet: true } as never);

import { extractFromUrl, extractFromLogo, dnaFromChips, mergeDna, emptyDna, type DnaResult } from "../lib/dna-extract";
import { deltaE2000 } from "../lib/dna-color";
import { safeFetch } from "../lib/net-guard";
import type { VisualDna, DnaChips } from "../lib/dna-types";

const root = process.cwd();
const urls = JSON.parse(fs.readFileSync(path.join(root, "benchmark", "dna-urls.json"), "utf8"));
const truthFile = JSON.parse(fs.readFileSync(path.join(root, "benchmark", "dna-truth.json"), "utf8"));
const TRUTH: Record<string, { colors: string[]; lod: string; category: string; font: string | null; chips: DnaChips }> = truthFile.brands;
const MATCH = 15;

type Source = "scrape" | "render" | "logo" | "chips";
interface Row {
  brand: string; url: string; kind: "main" | "alternate" | "small-business"; source: Source;
  outcome: string; scored: boolean; readable: boolean; pass: boolean | null;
  primary: string; primaryDE: number | null; colourRecall: number | null;
  lod: string; lodOk: boolean | null; category: string; categoryOk: boolean | null;
  font: string; fontOk: boolean | null; palette: string; confidence: string;
  ms: number; llmCalls: number; note: string; ambiguous: boolean;
}
const rows: Row[] = [];

function score(brandKey: string, dna: Partial<VisualDna>, source: Source) {
  const t = TRUTH[brandKey];
  if (!t || !dna.palette) return null;
  const pal = [dna.palette.primary.value, dna.palette.secondary.value, dna.palette.accent.value, dna.palette.neutral.value];
  const primaryDE = Math.min(...t.colors.map((c) => deltaE2000(dna.palette!.primary.value, c)));
  const recall = t.colors.filter((c) => pal.some((p) => deltaE2000(p, c) < MATCH)).length / t.colors.length;
  const hasLod = !!dna.light_or_dark && dna.light_or_dark.source !== "assumed";
  const lodOk = source === "logo" ? null : dna.light_or_dark ? dna.light_or_dark.value === t.lod : null;
  const catOk = dna.category ? dna.category.value === t.category : null;
  const fontOk = t.font && dna.headline_font_style ? dna.headline_font_style.value === t.font : null;
  return { primaryDE, recall, hasLod, lodOk, catOk, fontOk };
}

function push(brand: string, truthKey: string, url: string, kind: Row["kind"], source: Source, outcome: string, dna: Partial<VisualDna> | null, ms: number, llm: number, note = "") {
  const t = TRUTH[truthKey];
  const readable = !!dna && !!dna.palette && (outcome === "ok" || outcome === "js_rendered" || source === "logo" || source === "chips");
  const sc = dna && t ? score(truthKey, dna, source) : null;
  const primaryOk = sc ? sc.primaryDE < MATCH : null;
  // Scored = this brand HAS truth. A source that returned nothing (blocked / no logo / empty) is a FAIL, not skipped.
  const scored = !!t;
  const pass = !scored ? null : !readable || !sc ? false : source === "chips" ? !!primaryOk : !!(primaryOk && (sc.lodOk ?? true));
  rows.push({
    brand, url, kind, source, outcome, scored, readable, pass,
    primary: dna?.palette?.primary.value ?? "", primaryDE: sc ? Math.round(sc.primaryDE * 10) / 10 : null, colourRecall: sc ? Math.round(sc.recall * 100) / 100 : null,
    lod: dna?.light_or_dark?.value ?? "", lodOk: sc?.lodOk ?? null, category: dna?.category?.value ?? "", categoryOk: sc?.catOk ?? null,
    font: dna?.headline_font_style?.value ?? "", fontOk: sc?.fontOk ?? null,
    palette: dna?.palette ? [dna.palette.primary, dna.palette.secondary, dna.palette.accent, dna.palette.neutral].map((f) => `${f.value}(${f.source[0]}${f.confidence[0]})`).join(" ") : "",
    confidence: dna?.palette ? dna.palette.primary.confidence : "", ms, llmCalls: llm, note,
    ambiguous: !!(t as unknown as { ambiguous?: string })?.ambiguous,
  });
  const r = rows[rows.length - 1];
  console.log(`${brand.padEnd(26)} ${source.padEnd(6)} ${outcome.padEnd(11)} primary ${r.primary || "-"} ΔE ${r.primaryDE ?? "-"} lod ${r.lod || "-"}${r.lodOk === false ? "✗" : ""} cat ${r.category || "-"}${r.categoryOk === false ? "✗" : ""} ${r.pass === null ? "" : r.pass ? "PASS" : "FAIL"} ${ms}ms ${note}`);
}

async function fetchLogo(logoUrl: string): Promise<Buffer | null> {
  try {
    const r = await safeFetch(logoUrl, { headers: { "User-Agent": "Mozilla/5.0 (compatible; StrategeBrandReader/1.0; +https://stratege.in)" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length > 1500 && b.length < 3_000_000 ? b : null;
  } catch { return null; }
}

async function runOne(brand: string, url: string, kind: Row["kind"], truthKey: string) {
  // 1) scrape (static) ------------------------------------------------------
  const a = await extractFromUrl(url, { mode: "static" });
  push(brand, truthKey, url, kind, "scrape", a.outcome, a.outcome === "blocked" || a.outcome === "empty" || a.outcome === "error" ? null : a.dna, a.timings.total, a.llmCalls, a.blocked_reason ?? a.dna.warnings.join(" | ").slice(0, 80));
  // 2) render (forced headless) ----------------------------------------------
  const b = await extractFromUrl(url, { mode: "render" });
  push(brand, truthKey, url, kind, "render", b.outcome, b.outcome === "blocked" || b.outcome === "empty" || b.outcome === "error" ? null : b.dna, b.timings.total, b.llmCalls, b.blocked_reason ?? b.dna.warnings.join(" | ").slice(0, 80));
  // 3) logo (stand-in for a founder upload) -----------------------------------
  const logoUrl = [a, b].map((r: DnaResult) => r.dna.logo_url.value).find(Boolean) ?? null;
  const t0 = Date.now();
  const buf = logoUrl ? await fetchLogo(logoUrl) : null;
  if (buf) {
    try { push(brand, truthKey, url, kind, "logo", "ok", await extractFromLogo(buf, logoUrl as string), Date.now() - t0, 0, `logo file ${logoUrl!.slice(0, 60)}`); }
    catch (e) { push(brand, truthKey, url, kind, "logo", "error", null, Date.now() - t0, 0, `logo unreadable (${e instanceof Error ? e.message.slice(0, 40) : "?"})`); }
  } else push(brand, truthKey, url, kind, "logo", logoUrl ? "error" : "n/a", null, Date.now() - t0, 0, logoUrl ? "logo file could not be fetched" : "no logo found (site unreadable)");
  // 4) chips ------------------------------------------------------------------
  const chips = TRUTH[truthKey]?.chips ?? {};
  push(brand, truthKey, url, kind, "chips", "ok", mergeDna(emptyDna(), dnaFromChips(chips)), 0, 0, `chips ${JSON.stringify(chips)}`);
}

(async () => {
  for (const [name, url] of Object.entries<string>(urls.urls)) await runOne(name, url, "main", name);
  for (const [name, url] of Object.entries<string>(urls.alternates ?? {})) await runOne(`${name} (${url})`, url, "alternate", name);
  for (const [name, url] of Object.entries<string>(urls.small_business ?? {})) await runOne(name, url, "small-business", name);

  const dir = path.join(root, "benchmark", "audit");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "dna-test-results.json"), JSON.stringify(rows, null, 2));
  const cols = Object.keys(rows[0]) as (keyof Row)[];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  fs.writeFileSync(path.join(dir, "dna-test-results.csv"), [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n"));

  // per-source pass rates. Attempted = every brand that has truth (a blocked / empty / missing-logo source is a FAIL).
  const head = "| Source | Attempted | Readable | Pass | Pass rate (of attempted) | Pass rate (of readable) | Mean primary ΔE (readable) | Category correct | Light/dark correct | Font class correct | Avg time | Claude calls |";
  const lines: string[] = [];
  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}% (${n}/${d})` : "n/a");
  for (const [title, filter] of [
    ["All brands with truth", (r: Row) => true],
    ["Excluding brands whose truth is ambiguous (Sleepy Owl, Royal Enfield)", (r: Row) => !r.ambiguous],
  ] as [string, (r: Row) => boolean][]) {
    for (const kind of ["main", "alternate"] as const) {
      const block: string[] = [];
      for (const src of ["scrape", "render", "logo", "chips"] as Source[]) {
        const rs = rows.filter((r) => r.kind === kind && r.source === src && r.scored && filter(r));
        if (!rs.length) continue;
        const rd = rs.filter((r) => r.readable);
        const pass = rs.filter((r) => r.pass).length;
        const de = rd.filter((r) => r.primaryDE !== null);
        const mean = de.reduce((a, r) => a + (r.primaryDE as number), 0) / Math.max(1, de.length);
        const cat = rd.filter((r) => r.categoryOk !== null), lod = rd.filter((r) => r.lodOk !== null), font = rd.filter((r) => r.fontOk !== null);
        block.push(`| ${src}${src === "chips" ? " (colour only — category/look are scripted from truth)" : ""} | ${rs.length} | ${rd.length} | ${pass} | ${pct(pass, rs.length)} | ${pct(pass, rd.length)} | ${de.length ? mean.toFixed(1) : "n/a"} | ${pct(cat.filter((r) => r.categoryOk).length, cat.length)} | ${pct(lod.filter((r) => r.lodOk).length, lod.length)} | ${pct(font.filter((r) => r.fontOk).length, font.length)} | ${Math.round(rs.reduce((a, r) => a + r.ms, 0) / rs.length)}ms | ${rs.reduce((a, r) => a + r.llmCalls, 0)} |`);
      }
      if (block.length) lines.push(`\n**${title}${kind === "alternate" ? " — alternate domains" : ""}**\n`, head, "|---|---|---|---|---|---|---|---|---|---|---|---|", ...block);
    }
  }
  fs.writeFileSync(path.join(dir, "dna-test-report.md"), `# Brand DNA extraction test\n\nMatch = CIEDE2000 < ${MATCH}. Truth is PROVISIONAL (unsigned).\n\n${lines.join("\n")}\n`);
  console.log("\n" + lines.join("\n"));
  console.log("\nIdeogram calls: 0");
})();
