import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { isAllowedImageUrl, loadImageBuffer } from "@/lib/storage";
import { extractFromLogo, extractFromScreenshot, dnaFromChips, mergeDna, emptyDna } from "@/lib/dna-extract";
import { CATEGORIES, VIBES, IMAGERY_STYLES, type VisualDna } from "@/lib/dna-types";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Founder-supplied inputs for brands whose site could not be read (or who have none):
//   logoUrl / screenshotUrl — images already uploaded via /api/upload (allow-listed hosts only)
//   chips                   — two-tap answers (look, vibe, imagery, category)
// Merged into the current draft by source priority: logo > screenshot > chips > assumed.
const Body = z.object({
  draft: z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length < 20000, "too large").optional(),
  logoUrl: z.string().max(2000).optional(),
  screenshotUrl: z.string().max(2000).optional(),
  chips: z
    .object({
      look: z.enum(["light", "dark"]).optional(),
      vibe: z.enum(VIBES as [string, ...string[]]).optional(),
      imagery: z.enum(IMAGERY_STYLES as [string, ...string[]]).optional(),
      category: z.enum(CATEGORIES as [string, ...string[]]).optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    const rl = limits.scrape(user.id);
    if (!rl.ok) return NextResponse.json({ error: "Too many requests — try again in a bit." }, { status: 429 });

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    const { draft, logoUrl, screenshotUrl, chips } = parsed.data;

    const base: VisualDna = draft && (draft as { version?: number }).version === 1 ? (draft as unknown as VisualDna) : emptyDna();
    const parts: Partial<VisualDna>[] = [];
    let llmCalls = 0;

    if (chips) parts.push(dnaFromChips(chips as Parameters<typeof dnaFromChips>[0]));
    if (screenshotUrl && isAllowedImageUrl(screenshotUrl)) {
      const r = await extractFromScreenshot(await loadImageBuffer(screenshotUrl));
      parts.push(r.dna);
      llmCalls += r.llmCalls;
    }
    if (logoUrl && isAllowedImageUrl(logoUrl)) parts.push(await extractFromLogo(await loadImageBuffer(logoUrl), logoUrl));

    return NextResponse.json({ dna: mergeDna(base, ...parts), llmCalls });
  } catch (e: unknown) {
    return errorJson(e);
  }
}
