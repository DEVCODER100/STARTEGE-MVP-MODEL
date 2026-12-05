import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { AdState, OfferSchema, editAdText } from "@/lib/first-ad";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";
import { formatOffer } from "@/lib/first-ad-input";
import { captionFor } from "@/lib/onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const Body = z.object({
  state: AdState, offer: OfferSchema, cta: z.string().trim().max(24), // "" = no button
  headline: z.string().max(90).default(""), subhead: z.string().max(120).default(""),
});

// Free text edit: re-draws the offer/button layer over the stored picture.
export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    if (!limits.chat(user.id).ok) return NextResponse.json({ error: "Slow down a little." }, { status: 429 });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Please check the text and try again." }, { status: 400 });
    const { state, cta, headline, subhead } = parsed.data;
    const { offer, errors } = formatOffer(parsed.data.offer);
    const problem = Object.values(errors)[0];
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    const edited = await editAdText(state, offer, cta);
    if (edited.overflow) return NextResponse.json({ error: "That text is too long to fit under the picture. Use a smaller price or a shorter button." }, { status: 422 });
    return NextResponse.json({ url: edited.url, offer, caption: captionFor(headline, subhead, offer, cta) });
  } catch (e: unknown) {
    return errorJson(e, { fallback: "We couldn't update the text. Try again." });
  }
}
