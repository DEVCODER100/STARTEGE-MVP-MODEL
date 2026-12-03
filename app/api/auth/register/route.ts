import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";
import { humanCheck } from "@/lib/turnstile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200).refine((p) => p.trim().length > 0, "Password cannot be blank"),
  name: z.string().max(120).optional(),
  captchaToken: z.string().max(2048).optional(),
});

export async function POST(req: Request) {
  try {
    // Rate-limit by IP (best-effort)
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    const rl = limits.login(ip);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many attempts. Try again later.", retryAfterMs: rl.retryAfterMs },
        { status: 429 }
      );
    }

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    if (!(await humanCheck(parsed.data.captchaToken, ip))) {
      return NextResponse.json({ error: "Please complete the check and try again." }, { status: 400 });
    }
    const email = parsed.data.email.toLowerCase();
    const name = parsed.data.name?.trim() || null;

    const hash = await bcrypt.hash(parsed.data.password, 11);

    // Sign-up only ever CREATES an account. It must never attach a password to an existing
    // row (e.g. a Google-only account): this request proves nothing about who owns the email.
    // ON CONFLICT makes the check and the insert one atomic step.
    const sql = getDb();
    const created = await sql`
      INSERT INTO users (email, name, password_hash)
      VALUES (${email}, ${name}, ${hash})
      ON CONFLICT (email) DO NOTHING
      RETURNING id
    `;
    if (!created.length) {
      return NextResponse.json(
        { error: "An account with that email already exists. Sign in with your password or with Google." },
        { status: 409 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    return errorJson(e);
  }
}
