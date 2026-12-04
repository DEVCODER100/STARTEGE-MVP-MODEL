import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { getDb } from "@/lib/db";
import { rerenderOverBackground, resizeAd, type AdRenderState } from "@/lib/ad-imagegen";
import { limits } from "@/lib/security";
import { logEvent } from "@/lib/events";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// "Edit text" and "Resize": redraw over the stored picture and save a NEW version.
// No image model call, so no image credit. Earlier versions are never changed.
const Body = z.object({
  messageId: z.string().uuid(),
  headline: z.string().trim().min(1).max(60).optional(),
  subhead: z.string().trim().max(90).optional(),
  cta: z.string().trim().max(24).optional(),
  price: z.string().trim().max(20).optional(),
  aspectRatio: z.enum(["1:1", "4:5", "9:16", "16:9"]).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    if (!limits.chat(user.id).ok) return NextResponse.json({ error: "Slow down a little." }, { status: 429 });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Please check the text and try again." }, { status: 400 });
    const { messageId, aspectRatio, headline, subhead, cta, price } = parsed.data;

    const sql = getDb();
    const rows = await sql`
      SELECT m.chat_id, m.image_meta FROM chat_messages m
      JOIN chats c ON c.id = m.chat_id
      WHERE m.id = ${messageId} AND c.user_id = ${user.id} LIMIT 1
    `;
    const meta = rows[0]?.image_meta as (Record<string, unknown> & { renderState?: AdRenderState }) | undefined;
    const state = meta?.renderState;
    if (!state || state.v !== 3) {
      return NextResponse.json({ error: "This older ad cannot be edited this way. Ask for the change in the chat." }, { status: 400 });
    }

    const next: AdRenderState = {
      ...state,
      copy: {
        ...state.copy,
        headline: headline ?? state.copy.headline,
        subhead: subhead ?? state.copy.subhead,
        cta: cta === undefined ? state.copy.cta : cta || null,
      },
      price: price === undefined ? state.price : price || undefined,
    };
    const { url, state: drawn } = aspectRatio ? await resizeAd(next, aspectRatio) : await rerenderOverBackground(next);

    const newMeta = {
      ...meta,
      v: 2,
      copy: { headline: drawn.copy.headline, subhead: drawn.copy.subhead ?? "", cta: drawn.copy.cta },
      renderState: drawn,
    };
    const reply = aspectRatio ? `Resized to ${aspectRatio}.` : "Updated the text.";
    const inserted = await sql`
      INSERT INTO chat_messages (chat_id, role, content, image_url, image_meta)
      VALUES (${rows[0].chat_id}, 'assistant', ${reply}, ${url}, ${JSON.stringify(newMeta)}::jsonb)
      RETURNING id
    `;
    await sql`UPDATE chats SET updated_at = now() WHERE id = ${rows[0].chat_id}`;
    await logEvent(user.id, "image_generated", { kind: aspectRatio ? "resize" : "edit_text", fallback: false });
    return NextResponse.json({ url, messageId: inserted[0].id });
  } catch (e: unknown) {
    return errorJson(e);
  }
}
