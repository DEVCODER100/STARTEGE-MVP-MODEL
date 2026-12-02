import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { readFromText, readFromUrl, SITE_FAILED } from "@/lib/onboarding";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Step 2/3: website link OR two lines → name, product, customer, location (blank if unknown).
const Body = z.union([
  z.object({ url: z.string().trim().min(3).max(300) }),
  z.object({ text: z.string().trim().min(8).max(600) }),
]);

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    if (!limits.scrape(user.id).ok) {
      return NextResponse.json({ error: "Too many tries — wait a few minutes." }, { status: 429 });
    }
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Add a website link, or two lines about your business." }, { status: 400 });
    }
    if ("text" in parsed.data) return NextResponse.json(await readFromText(parsed.data.text));
    const result = await readFromUrl(parsed.data.url).catch(() => null);
    if (!result) return NextResponse.json({ error: SITE_FAILED, useText: true }, { status: 422 });
    return NextResponse.json(result);
  } catch (e: unknown) {
    return errorJson(e);
  }
}
