/**
 * Phase 1 run for 5 businesses on MOCKS: no network, no database, no paid calls.
 * The "picture" is a drawn placeholder; layouts, text layer, prompts and style
 * rotation are the real code. Two ads per business show the no-repeat rule.
 *   npx tsx scripts/phase1-mock.ts   → outputs/phase1-mock/
 */
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { createStyledAd, type RenderImage, type CreateAdInput } from "../lib/ad-create";
import { copyProblems } from "../lib/ad-brief-v3";

const OUT = path.join(process.cwd(), "outputs", "phase1-mock");
fs.mkdirSync(OUT, { recursive: true });
GlobalFonts.registerFromPath(path.join(process.cwd(), "fonts", "Inter_18pt-Bold.ttf"), "MockInter");

const mockRender: RenderImage = async ({ resolution, headline, subhead, style, colors }) => {
  const [W, H] = resolution.split("x").map(Number);
  const c = createCanvas(W, H);
  const x = c.getContext("2d");
  const light = style.panelTone === "light";
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, light ? "#EFE9DF" : colors[0]);
  g.addColorStop(1, light ? "#DCD3C4" : "#14161A");
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  x.fillStyle = light ? "#1B1B1B" : "#FFFFFF";
  x.textAlign = "center";
  let size = W * 0.09;
  do { x.font = `${size}px MockInter`; size -= 4; } while (x.measureText(headline).width > W * 0.85);
  x.fillText(headline, W / 2, H * 0.14);
  x.font = `${W * 0.034}px MockInter`;
  x.fillText(subhead, W / 2, H * 0.2, W * 0.85);
  if (style.showsProduct) {
    // a stand-in "product", kept in the middle of the frame
    x.fillStyle = colors[1];
    x.beginPath();
    x.roundRect(W * 0.3, H * 0.32, W * 0.4, H * 0.34, 60);
    x.fill();
  }
  x.fillStyle = light ? "#555555" : "#CCCCCC";
  x.font = `${W * 0.022}px MockInter`;
  x.fillText(`MOCK PICTURE · ${style.label}`, W / 2, H * 0.27);
  return c.toBuffer("image/png");
};

const businesses: { id: string; input: Omit<CreateAdInput, "seed"> }[] = [
  { id: "cafe", input: { business: { name: "Brew and Bun", product: "cafe serving cold coffee and butter croissants", audience: "college students", location: "Indore" }, goal: "sales", offer: { price: "₹199", oldPrice: "₹280", date: "Till 6 PM today" }, colors: ["#6F4E37", "#E9A23B"] } },
  { id: "gym", input: { business: { name: "IronWorks", product: "neighbourhood gym with strength training", audience: "working professionals", location: "Pune" }, goal: "enquiries", offer: { discount: "2 months extra", date: "Joining closes Friday" }, colors: ["#B3120A", "#FFD400"] } },
  { id: "coaching", input: { business: { name: "Sharma Classes", product: "coaching class for maths and science, classes 9 and 10", audience: "parents of school students" }, goal: "launch", offer: { date: "New batch from 5 January" }, colors: ["#1F3BB3", "#FFC107"] } },
  { id: "clothing", input: { business: { name: "Rangmahal", product: "clothing shop with hand block printed kurtas", audience: "women who like everyday ethnic wear", location: "Jaipur" }, goal: "sales", offer: { price: "Rs 1,299/-" }, colors: ["#8C1C3A", "#D4AF37"] } },
  { id: "software", input: { business: { name: "Ledgerly", product: "invoicing software app for freelancers", audience: "freelancers" }, goal: "followers", colors: ["#0F766E", "#34D399"] } },
];

(async () => {
  const cells: { label: string; image: Buffer }[][] = [[], []];
  const log: string[] = [];
  let failures = 0;
  const check = (name: string, ok: boolean) => { if (!ok) { failures++; console.log("FAIL", name); } };
  const prompts = new Set<string>();

  for (const b of businesses) {
    const used: string[] = [];
    for (let round = 0; round < 2; round++) {
      const ad = await createStyledAd({ ...b.input, seed: `${b.id}:${round}`, avoidStyles: used.slice(0, 1) }, { render: mockRender, mockCopy: true });
      check(`${b.id} did not repeat the last style`, !used.includes(ad.styleId));
      used.unshift(ad.styleId);
      const o = b.input.offer ?? {};
      check(`${b.id} price drawn exactly`, ad.extras.price === o.price && ad.extras.oldPrice === o.oldPrice);
      // Judge by what is actually DRAWN: a chip only renders beside a price; otherwise it must be in the offer line.
      const visible = [ad.extras.price && ad.extras.discount, ad.extras.urgency].filter(Boolean).join(" ");
      check(`${b.id} discount is visible on the ad`, !o.discount || visible.includes(o.discount));
      check(`${b.id} offer date is visible on the ad`, !o.date || visible.includes(o.date));
      check(`${b.id} no invented checklist`, !ad.extras.bullets?.length);
      for (const fact of [o.price, o.oldPrice, o.discount, o.date]) check(`${b.id} offer fact "${fact}" kept out of the image prompt`, !fact || !ad.prompt.includes(fact));
      prompts.add(ad.prompt);
      cells[round].push({ label: `${b.id} · ${ad.styleId} · ${ad.layout}`, image: ad.image });
      fs.writeFileSync(path.join(OUT, `${b.id}-${round + 1}.jpg`), ad.image);
      log.push(`=== ${b.id} #${round + 1} | kind ${ad.kind} | style ${ad.styleId} | layout ${ad.layout}\n${ad.prompt}\nwarnings: ${ad.warnings.join(" | ") || "none"}\n`);
      console.log(b.id.padEnd(9), ad.kind.padEnd(9), ad.styleId.padEnd(19), ad.layout.padEnd(7), "|", ad.headline, "|", ad.extras.cta);
    }
  }
  check("every prompt is different", prompts.size === businesses.length * 2);
  check("validator rejects invented claims", copyProblems("Best Coffee In Town", "100% organic", undefined, "cafe").length > 0);
  check("validator rejects repeated offer", copyProblems("Big Sale Today", "From Brew", { price: "₹199" }, "cafe").length > 0);
  check("validator accepts plain facts", copyProblems("Cold Coffee And Croissants", "From Brew and Bun", { price: "₹199" }, "cold coffee croissants brew and bun").length === 0);

  const CW = 448, CH = 560, G = 20, LAB = 40;
  const comp: sharp.OverlayOptions[] = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i < cells[r].length; i++) {
    const left = G + i * (CW + G), top = G + r * (CH + LAB + G);
    comp.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${LAB}"><text x="0" y="26" font-family="Arial" font-size="19" font-weight="700" fill="#171713">${cells[r][i].label}</text></svg>`), left, top });
    comp.push({ input: await sharp(cells[r][i].image).resize(CW, CH).toBuffer(), left, top: top + LAB });
  }
  await sharp({ create: { width: G + 5 * (CW + G), height: G + 2 * (CH + LAB + G), channels: 3, background: "#F5F1E8" } })
    .composite(comp).jpeg({ quality: 90 }).toFile(path.join(OUT, "sheet.jpg"));
  fs.writeFileSync(path.join(OUT, "prompts.txt"), log.join("\n"));
  console.log(failures ? `\n${failures} checks FAILED` : "\nall checks passed · 0 paid calls");
  process.exit(failures ? 1 : 0);
})();
