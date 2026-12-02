/**
 * Phase 2 verification harness — tests 1, 3, 8 (founder judges the renders).
 *
 * Runs the Sharp text-overlay path directly over SYNTHETIC backgrounds, so it
 * needs NO Ideogram call, NO API key and NO credits. It exercises exactly the
 * code changed in Phase 2 Part A + the logo fix:
 *   • test 1 — HERO_TYPE, no product, bold mood → full-width uppercase display
 *              headline (fill), extra-bold, logo bottom-right.
 *   • test 3 — uploaded logo placed with correct contrast handling, for BOTH a
 *              flat/opaque logo (the white-rectangle bug) and a transparent
 *              cut-out logo, over a dark slot and a light slot.
 *   • test 8 — the test-1 render downscaled to 200px wide → headline still legible.
 *
 * Run:  npx tsx scripts/phase2-verify.ts
 *       (if tsx is not installed:  npm i -D tsx)
 * Out:  PHASE2_OUT env, else ./outputs/phase2-renders/  (relative to repo root)
 */
import sharp from "sharp";
import fs from "fs";
import path from "path";
import { drawSplitAdText } from "../lib/text-overlay";
import { resolveArchetypeConfig } from "../lib/layout-archetypes";

const OUT = process.env.PHASE2_OUT || path.join(process.cwd(), "outputs", "phase2-renders");
fs.mkdirSync(OUT, { recursive: true });

const W = 1080;
const H = 1080;

// A "bold" mood background: a hard diagonal split (dark ↔ deep green) rasterised
// from SVG. Gives us a genuinely mixed luminance field to test the scrim + logo
// contrast logic against.
function boldBackground(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#0A0C0F"/>
    <polygon points="${W},0 ${W},${H} 0,${H}" fill="#0E5C43"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// A half-dark / half-light field so a single render shows the logo on BOTH a dark
// slot (bottom-right dark) and a light slot when the corner is flipped.
function splitLightDarkBackground(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect x="0" y="0" width="${W}" height="${H}" fill="#0A0C0F"/>
    <rect x="0" y="0" width="${W / 2}" height="${H}" fill="#F5F1EA"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// A FLAT/OPAQUE logo (no transparency) — a solid badge with a wordmark. This is
// the asset that triggered the blank-white-rectangle bug. With the fix it must
// render as itself, never a white box.
function opaqueLogo(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="200">
    <rect width="480" height="200" fill="#101418"/>
    <circle cx="100" cy="100" r="54" fill="#5DCAA5"/>
    <text x="180" y="128" font-family="Arial, sans-serif" font-size="72" font-weight="800" fill="#FFFFFF">ACME</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer(); // opaque: full-canvas rect
}

// A TRANSPARENT cut-out logo — shape on a clear background. On a dark slot this
// should be silhouetted to white; on a light slot, drawn as-is.
function transparentLogo(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="200">
    <circle cx="100" cy="100" r="54" fill="#0A0C0F"/>
    <text x="180" y="128" font-family="Arial, sans-serif" font-size="72" font-weight="800" fill="#0A0C0F">ACME</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer(); // background stays transparent
}

const palette = { bg: "#0A0C0F", accent: "#5DCAA5", text: "#FFFFFF" };
const heroType = resolveArchetypeConfig("HERO_TYPE");

async function save(name: string, buf: Buffer) {
  const p = path.join(OUT, name);
  fs.writeFileSync(p, buf);
  console.log("wrote", p, `(${buf.length} bytes)`);
}

async function main() {
  const bold = await boldBackground();
  const splitBg = await splitLightDarkBackground();
  const opaque = await opaqueLogo();
  const transparent = await transparentLogo();

  // ── TEST 1 — HERO_TYPE, no product, bold mood, logo bottom-right ────────────
  const test1 = await drawSplitAdText(bold, {
    textSide: "left",
    headline: "Unleash your edge",
    subhead: "Built for founders who ship",
    cta: "Start Free",
    palette,
    logo: transparent,
    archetype: heroType,
  });
  await save("test1_hero_type.jpg", test1);

  // ── TEST 3 — logo contrast handling (the white-rectangle fix) ───────────────
  // Opaque logo, dark slot (bottom-right of the bold bg is dark): must NOT be a
  // white box — must render the ACME badge with a soft light pad.
  await save(
    "test3_opaque_dark_br.jpg",
    await drawSplitAdText(bold, { textSide: "left", headline: "Level up", subhead: "", cta: "Buy Now", palette, logo: opaque, archetype: heroType })
  );
  // Opaque logo, light slot (force bottom-left over the light half).
  await save(
    "test3_opaque_light_bl.jpg",
    await drawSplitAdText(splitBg, { textSide: "left", headline: "Level up", subhead: "", cta: "Buy Now", palette, logo: opaque, logoCorner: "bl", archetype: heroType })
  );
  // Transparent logo, dark slot → white silhouette.
  await save(
    "test3_transparent_dark_br.jpg",
    await drawSplitAdText(bold, { textSide: "left", headline: "Level up", subhead: "", cta: "Buy Now", palette, logo: transparent, archetype: heroType })
  );
  // Transparent logo, light slot → original.
  await save(
    "test3_transparent_light_bl.jpg",
    await drawSplitAdText(splitBg, { textSide: "left", headline: "Level up", subhead: "", cta: "Buy Now", palette, logo: transparent, logoCorner: "bl", archetype: heroType })
  );

  // ── TEST 8 — thumbnail legibility: downscale test 1 to 200px wide ───────────
  const thumb = await sharp(test1).resize({ width: 200 }).png().toBuffer();
  await save("test8_thumbnail_200.png", thumb);

  console.log("\nDone. Renders in:", OUT);
  console.log("Founder inspects visually — this harness does not self-certify.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
