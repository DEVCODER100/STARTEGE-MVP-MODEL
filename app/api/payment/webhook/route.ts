import { NextResponse } from "next/server";
import { handleWebhook } from "@/lib/webhook";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const r = await handleWebhook(req);
    return NextResponse.json(r.body, { status: r.status });
  } catch (e) {
    return errorJson(e);
  }
}
