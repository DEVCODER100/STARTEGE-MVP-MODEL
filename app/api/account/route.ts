import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { deleteAccount } from "@/lib/account";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ confirm: z.literal("DELETE"), password: z.string().max(200).optional() });

export async function DELETE(req: Request) {
  try {
    const user = await getOrCreateUser({ allowRestricted: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });
    // Accounts with a password must prove it; Google-only accounts rely on the signed-in session.
    if (user.password_hash && !(await bcrypt.compare(parsed.data.password ?? "", String(user.password_hash)))) {
      return NextResponse.json({ error: "That password is not correct." }, { status: 403 });
    }
    await deleteAccount(String(user.id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorJson(e);
  }
}
