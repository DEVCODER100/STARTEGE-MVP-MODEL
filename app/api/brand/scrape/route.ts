import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { extractFromUrl } from "@/lib/dna-extract";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";
import { AccountRestricted } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60; // headless render + vision pass can take ~20-30 s on JS-only sites

const Body = z.object({
  url: z.string().min(3).max(300),
  mode: z.enum(["auto", "static", "render"]).optional(),
});

// Brand import. Returns the legacy `data` shape (so older callers keep working) PLUS the
// Brand DNA draft. A blocked site (401/403/429 or robots.txt) is NOT bypassed: `outcome` is
// "blocked" and `rescue` lists what to ask the founder for (logo / screenshot / chips).
export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    const rl = limits.scrape(user.id);
    if (!rl.ok) {
      return NextResponse.json({ ok: false, error: "Too many website reads — try again in a bit." }, { status: 429 });
    }

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid url", details: parsed.error.flatten() }, { status: 400 });
    }

    const r = await extractFromUrl(parsed.data.url, { mode: parsed.data.mode ?? "auto" });
    return NextResponse.json({
      ok: true,
      outcome: r.outcome,
      blocked_reason: r.blocked_reason ?? null,
      rescue: r.rescue,
      dna: r.dna,
      data: {
        url: r.finalUrl,
        brand_name: r.brand.name,
        product: r.brand.product,
        description: r.brand.description,
        ogImage: r.brand.ogImage,
        headings: r.brand.headings,
        brand_colors: r.outcome === "blocked" || r.outcome === "empty" || r.outcome === "error" ? null : r.dna.palette.primary.value,
      },
    });
  } catch (e: unknown) {
    if (e instanceof AccountRestricted) return errorJson(e);
    if (e instanceof Error && e.message === "Unauthenticated") {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    console.error("[api-error] brand/scrape", e);
    return NextResponse.json({ ok: false, error: "Couldn't read that website." }, { status: 200 });
  }
}
