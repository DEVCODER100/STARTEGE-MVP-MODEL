import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { ageBand } from "@/lib/age";
import { recordAge } from "@/lib/account-age";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ dob: z.string().max(10) });

// One-time age question for accounts created before the age check existed.
export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser({ allowRestricted: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    const band = parsed.success ? ageBand(parsed.data.dob) : null;
    if (!band) return NextResponse.json({ error: "Enter a valid date of birth." }, { status: 400 });
    await recordAge(String(user.id), band);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
