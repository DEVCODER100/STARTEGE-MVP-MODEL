import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { logEvent } from "@/lib/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Client-side events (copy, download) post here.
const Body = z.object({
  type: z.enum(["angle_copied", "image_downloaded", "onboarding_started", "onboarding_step", "ad_feedback"]),
  // small, flat values only (no free text)
  metadata: z.record(z.string().max(30), z.union([z.string().max(60), z.number(), z.boolean()])).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid" }, { status: 400 });
    }
    await logEvent(user.id, parsed.data.type, parsed.data.metadata);
    return NextResponse.json({ ok: true });
  } catch {
    // Analytics endpoint — never surface errors loudly.
    return NextResponse.json({ ok: false });
  }
}
