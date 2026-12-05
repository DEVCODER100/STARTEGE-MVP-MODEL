import { NextResponse } from "next/server";
import { getOrCreateUser } from "@/lib/users";
import { getDb } from "@/lib/db";
import { AdRequest, makeFirstAd, once } from "@/lib/first-ad";
import { recentStyles, recordStyle } from "@/lib/repeat-guard";
import { withImages } from "@/lib/usage";
import { logEvent } from "@/lib/events";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";
import { LimitError } from "@/lib/limit-error";
import { ndjson } from "@/lib/ndjson";
import { nameProblem, productProblem } from "@/lib/first-ad-input";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    const parsed = AdRequest.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Please check your answers and try again." }, { status: 400 });
    const body = parsed.data;
    const problem = nameProblem(body.facts.name) ?? productProblem(body.facts.product, body.facts.name);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });

    return ndjson(async (emit) => {
      const ad = await once(`${user.id}:${body.requestId}`, async () => {
        if (!limits.generation(user.id).ok) throw new LimitError("You've made a lot of ads this hour. Try again shortly.");
        const avoidStyles = [...(await recentStyles(user.id)), ...body.avoidStyles];
        // A failed generation is refunded, so it costs the user nothing.
        const made = await withImages(user.id, 1, () =>
          makeFirstAd({ ...body, avoidStyles }, user.id, (copy) => emit({ type: "copy", ...copy }))
        );
        await recordStyle(user.id, made.state.styleId);
        await logEvent(user.id, "first_ad", { styleId: made.state.styleId, mock: made.mock });
        try {
          await getDb()`INSERT INTO generated_images (user_id, url, headline, source) VALUES (${user.id}, ${made.url}, ${made.headline}, 'studio')`;
        } catch {
          /* library is best-effort */
        }
        return made;
      });
      emit({ type: "done", ad });
    }, "We couldn't make your ad. Nothing was counted — try again.");
  } catch (e: unknown) {
    return errorJson(e, { fallback: "We couldn't make your ad. Nothing was counted — try again." });
  }
}
