import sharp from "sharp";
import { chat } from "./claude";
import { runStats } from "./run-stats";

// ─────────────────────────────────────────────────────────────────────────────
// VISION CHECK for poster mode. Ideogram draws only the headline + subheadline, so
// those are the strings to verify. Claude (Sonnet, vision) TRANSCRIBES what it reads;
// the comparison to the intended text happens HERE in code (never by trusting a
// model-made pass/fail). It also reports how far the headline sits from each edge
// (must be ≥ the margin) and roughly how big the subheadline is.
// ─────────────────────────────────────────────────────────────────────────────

export interface PosterVerification {
  checked: boolean; // false when the vision call itself failed (treated as "unverified")
  ok: boolean; // spelling AND margin (not the advisory checks)
  headlineRead?: string;
  subheadRead?: string;
  headlineOk?: boolean;
  subheadOk?: boolean;
  margins?: { left: number; right: number; top: number }; // headline distance from each edge, % of the image
  marginOk?: boolean;
  subheadHeightPct?: number; // advisory: subheadline text height, % of image height
  bottomZoneClear?: boolean; // advisory: the reserved empty zone really is empty
  issues: string[]; // human-readable failures + advisories
  error?: string;
}

const SYSTEM = `You are a strict proofreader and layout inspector for an advertisement poster image.
You will be told the bottom share of the image that should be EMPTY (no text, no product).
Return ONLY JSON, no preamble or fences:
{
 "headline_read": "the big headline text EXACTLY as printed, letter for letter (use \\n for line breaks)",
 "subhead_read": "the subheadline text EXACTLY as printed, letter for letter",
 "headline_margins_pct": {"left": n, "right": n, "top": n},
 "subhead_height_pct": n,
 "bottom_zone_clear": true|false
}
Rules:
- Transcribe what is actually drawn, even if it is misspelled or garbled. Never correct it. Never guess from context.
- headline_margins_pct: distance from the outermost pixels of the HEADLINE letters to the left, right and top image edge, as a percentage of the image width (left/right) or height (top). Estimate carefully.
- subhead_height_pct: approximate height of one line of the subheadline text (ascender to descender) as a percentage of the image height.
- bottom_zone_clear: true only if the bottom zone contains no text, buttons, logos or any part of the product.
- Ignore tiny text that is physically part of the product (keycaps, device labels).`;

// Ignore case, whitespace and ASCII/typographic punctuation; keep every letter and digit (any script).
const norm = (s: string) => s.toLowerCase().replace(/[\s!-\/:-@\[-`{-~‘’“”–—…]+/g, "");

export async function verifyPosterText(
  image: Buffer,
  expected: { headline: string; subhead: string },
  opts: { marginFrac?: number; zoneFrac?: number } = {}
): Promise<PosterVerification> {
  const marginPct = (opts.marginFrac ?? 0.06) * 100;
  const zonePct = Math.round((opts.zoneFrac ?? 0.2) * 100);
  try {
    runStats.visionCalls += 1;
    const small = await sharp(image).resize({ width: 1024, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    const r = await chat({
      model: "sonnet",
      system: SYSTEM,
      temperature: 0,
      maxTokens: 400,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `The bottom ${zonePct}% of the image should be empty. Inspect the poster and return the JSON.` },
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${small.toString("base64")}` } },
          ],
        },
      ],
    });
    const cleaned = r.text.replace(/```(json)?/gi, "");
    const a = cleaned.indexOf("{"), b = cleaned.lastIndexOf("}");
    if (a === -1 || b === -1) throw new Error("vision returned no JSON");
    const o = JSON.parse(cleaned.slice(a, b + 1));

    const headlineRead = String(o.headline_read ?? "").replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
    const subheadRead = String(o.subhead_read ?? "").replace(/\s+/g, " ").trim();
    const headlineOk = norm(headlineRead) === norm(expected.headline);
    const subheadOk = norm(subheadRead) === norm(expected.subhead);
    const m = o.headline_margins_pct ?? {};
    const margins = { left: Number(m.left), right: Number(m.right), top: Number(m.top) };
    const marginKnown = [margins.left, margins.right, margins.top].every((n) => Number.isFinite(n));
    const marginOk = marginKnown && Math.min(margins.left, margins.right, margins.top) >= marginPct - 0.25;
    const subheadHeightPct = Number.isFinite(Number(o.subhead_height_pct)) ? Number(o.subhead_height_pct) : undefined;
    const bottomZoneClear = typeof o.bottom_zone_clear === "boolean" ? o.bottom_zone_clear : undefined;

    const issues: string[] = [];
    if (!headlineOk) issues.push(`headline misspelled: expected "${expected.headline}", read "${headlineRead}"`);
    if (!subheadOk) issues.push(`subhead misspelled: expected "${expected.subhead}", read "${subheadRead}"`);
    if (!marginKnown) issues.push("headline margins could not be measured");
    else if (!marginOk)
      issues.push(`headline inside the ${marginPct}% margin: left ${margins.left}%, right ${margins.right}%, top ${margins.top}%`);
    if (subheadHeightPct !== undefined && subheadHeightPct < 2.5)
      issues.push(`advisory: subhead text height ≈ ${subheadHeightPct}% (< 2.5% minimum)`);
    if (bottomZoneClear === false) issues.push("advisory: the reserved bottom zone is not clear (text or product intrudes)");

    return {
      checked: true,
      ok: headlineOk && subheadOk && marginOk,
      headlineRead, subheadRead, headlineOk, subheadOk, margins, marginOk, subheadHeightPct, bottomZoneClear, issues,
    };
  } catch (e) {
    return { checked: false, ok: false, issues: ["vision check unavailable"], error: e instanceof Error ? e.message : String(e) };
  }
}

// "advisory: …" lines are for us, not for users: they are logged and drive one free retry.
export const isAdvisory = (issue: string) => issue.startsWith("advisory:");
export const advisoryNote = (issues: string[]) =>
  issues.some(isAdvisory)
    ? "Make the subheadline larger and keep the bottom zone completely empty: no text, buttons or product there."
    : undefined;
