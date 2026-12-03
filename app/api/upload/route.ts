import { NextResponse } from "next/server";
import { getOrCreateUser } from "@/lib/users";
import { storeImage } from "@/lib/storage";
import { limits } from "@/lib/security";
import { cleanImage, tooLarge } from "@/lib/upload-check";
import { errorJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(req: Request) {
  try {
    const user = await getOrCreateUser();

    const rl = limits.generation(user.id);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many uploads — slow down a bit.", retryAfterMs: rl.retryAfterMs },
        { status: 429 }
      );
    }

    if (tooLarge(req, MAX_BYTES)) {
      return NextResponse.json({ error: "Image is too large (max 8 MB)." }, { status: 413 });
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image is too large (max 8 MB)." },
        { status: 413 }
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const image = await cleanImage(buf);
    if (!image) {
      return NextResponse.json(
        { error: "Unsupported file. Upload a JPG, PNG, or WebP image." },
        { status: 415 }
      );
    }

    const url = await storeImage(image.buf, image.ext);
    return NextResponse.json({ url });
  } catch (e: unknown) {
    return errorJson(e, { fallback: "Upload failed" });
  }
}
