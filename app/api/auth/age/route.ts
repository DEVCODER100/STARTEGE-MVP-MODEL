import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { AGE_BLOCK_COOKIE, AGE_BLOCK_SECONDS, AGE_OK_COOKIE, AGE_OK_SECONDS, ageBand, ageCookie, ageToken } from "@/lib/age";
import { AGE_REFUSED } from "@/lib/age-message";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ dob: z.string().max(10) });

// The first step of sign-up. Nothing is written anywhere: only a cookie in this browser.
export async function POST(req: Request) {
  try {
    const blocked = () => NextResponse.json({ error: AGE_REFUSED, blocked: true }, { status: 403 });
    if (cookies().get(AGE_BLOCK_COOKIE)) return blocked();

    const parsed = Body.safeParse(await req.json().catch(() => null));
    const band = parsed.success ? ageBand(parsed.data.dob) : null;
    if (!band) return NextResponse.json({ error: "Enter a valid date of birth." }, { status: 400 });

    if (band !== "18_plus") {
      const res = blocked();
      res.cookies.set(AGE_BLOCK_COOKIE, "1", ageCookie(AGE_BLOCK_SECONDS));
      res.cookies.delete(AGE_OK_COOKIE);
      return res;
    }
    const res = NextResponse.json({ ok: true });
    res.cookies.set(AGE_OK_COOKIE, await ageToken(), ageCookie(AGE_OK_SECONDS));
    return res;
  } catch (e) {
    return errorJson(e);
  }
}
