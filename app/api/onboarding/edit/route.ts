import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { AdState, OfferSchema, editAdText } from "@/lib/first-ad";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const Body = z.object({ state: AdState, offer: OfferSchema, cta: z.string().trim().max(24) }); // "" = no button

// Free text edit: re-draws the offer/button layer over the stored picture.
export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    if (!limits.chat(user.id).ok) return NextResponse.json({ error: "Slow down a little." }, { status: 429 });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Please check the text and try again." }, { status: 400 });
    const url = await editAdText(parsed.data.state, parsed.data.offer, parsed.data.cta);
    return NextResponse.json({ url });
  } catch (e: unknown) {
    return errorJson(e, { fallback: "We couldn't update the text. Try again." });
  }
}
