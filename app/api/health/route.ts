import { NextResponse } from "next/server";
import { pingDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// For uptime monitors. Reports only up or down: no versions, hosts or error text.
export async function GET() {
  try {
    await Promise.race([
      pingDb(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("database timeout")), 5000)),
    ]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[health]", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
