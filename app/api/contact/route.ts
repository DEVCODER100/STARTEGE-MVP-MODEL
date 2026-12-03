import { NextResponse } from "next/server";
import { ContactBody, deliverContact } from "@/lib/contact";
import { humanCheck } from "@/lib/turnstile";
import { clientIp } from "@/lib/rate-limit";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    if (Number(req.headers.get("content-length") ?? 0) > 20_000) {
      return NextResponse.json({ error: "That message is too long." }, { status: 413 });
    }
    const parsed = ContactBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter your name, a valid email and a message of at least 10 characters." }, { status: 400 });
    }
    if (parsed.data.website) return NextResponse.json({ ok: true }); // bot: drop quietly
    if (!(await humanCheck(parsed.data.captchaToken, clientIp(req)))) {
      return NextResponse.json({ error: "Please complete the check and try again." }, { status: 400 });
    }
    if (!(await deliverContact(parsed.data))) {
      return NextResponse.json({ error: "The contact form isn't connected yet, so your message was not sent." }, { status: 503 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
