import { NextResponse } from "next/server";
import { getOrCreateUser } from "@/lib/users";
import { getDb } from "@/lib/db";
import { AdRequest, makeFirstAd, once } from "@/lib/first-ad";
import { recentStyles, recordStyle } from "@/lib/repeat-guard";
import { consumeImage } from "@/lib/usage";
import { logEvent } from "@/lib/events";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    const parsed = AdRequest.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Please check your answers and try again." }, { status: 400 });
    const body = parsed.data;

    const ad = await once(`${user.id}:${body.requestId}`, async () => {
      if (!limits.generation(user.id).ok) throw new Error("RATE_LIMIT");
      const avoidStyles = [...(await recentStyles(user.id)), ...body.avoidStyles];
      const made = await makeFirstAd({ ...body, avoidStyles }, user.id);
      // Counted only after success: a failed generation costs the user nothing.
      await consumeImage(user.id);
      await recordStyle(user.id, made.state.styleId);
      await logEvent(user.id, "first_ad", { styleId: made.state.styleId, mock: made.mock });
      try {
        await getDb()`INSERT INTO generated_images (user_id, url, headline, source) VALUES (${user.id}, ${made.url}, ${made.headline}, 'studio')`;
      } catch {
        /* library is best-effort */
      }
      return made;
    });
    return NextResponse.json(ad);
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "RATE_LIMIT") {
      return NextResponse.json({ error: "You've made a lot of ads this hour. Try again shortly." }, { status: 429 });
    }
    return errorJson(e, { fallback: "We couldn't make your ad. Nothing was counted — try again." });
  }
}
