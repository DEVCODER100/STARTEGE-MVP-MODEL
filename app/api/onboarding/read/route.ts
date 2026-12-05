import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateUser } from "@/lib/users";
import { readFromText, readFromUrl, SITE_FAILED } from "@/lib/onboarding";
import { limits } from "@/lib/security";
import { errorJson } from "@/lib/http";
import { ndjson } from "@/lib/ndjson";
import { descriptionProblem, linkProblem } from "@/lib/first-ad-input";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Step 2/3: website link OR two lines → name, product, customer, location (blank if unknown).
const Body = z.union([
  z.object({ url: z.string().trim().min(3).max(300) }),
  z.object({ text: z.string().trim().min(8).max(600) }),
]);

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();
    if (!limits.scrape(user.id).ok) {
      return NextResponse.json({ error: "Too many tries — wait a few minutes." }, { status: 429 });
    }
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Add a website link, or two lines about your business." }, { status: 400 });
    }
    const input = parsed.data;
    const problem = "text" in input ? descriptionProblem(input.text) : linkProblem(input.url);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });

    // Findings are sent as they are found: first what the site shows, then the details.
    return ndjson(async (emit) => {
      if ("text" in input) return emit({ type: "done", ...(await readFromText(input.text)) });
      const result = await readFromUrl(input.url, (site) => emit({ type: "site", ...site })).catch(() => null);
      emit(result ? { type: "done", ...result } : { type: "error", error: SITE_FAILED, useText: true });
    }, "We couldn't read that. Try again.");
  } catch (e: unknown) {
    return errorJson(e);
  }
}
