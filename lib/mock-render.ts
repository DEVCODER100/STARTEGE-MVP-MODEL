import path from "path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import type { RenderImage } from "./ad-create";

// Stand-in for the image model (AD_MOCK=1 or no Ideogram key): draws a plain
// placeholder with the headline, so the whole flow can be tested for free.
export const mockRender: RenderImage = async ({ resolution, headline, subhead, style, colors }) => {
  GlobalFonts.registerFromPath(path.join(process.cwd(), "fonts", "Inter_18pt-Bold.ttf"), "MockInter");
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
