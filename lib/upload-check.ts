// Server-side upload checks: real format by content, bounded pixels, metadata removed.
import sharp from "sharp";

const FORMATS = { jpeg: "jpg", png: "png", webp: "webp" } as const;

/** Re-encodes a JPG/PNG/WebP (dropping EXIF such as location). null = not an accepted image. */
export async function cleanImage(buf: Buffer): Promise<{ buf: Buffer; ext: "jpg" | "png" | "webp" } | null> {
  try {
    const img = sharp(buf, { limitInputPixels: 40_000_000 });
    const { format } = await img.metadata();
    if (format !== "jpeg" && format !== "png" && format !== "webp") return null;
    return { buf: await img.rotate().toFormat(format, { quality: 90 }).toBuffer(), ext: FORMATS[format] };
  } catch {
    return null;
  }
}

/** Reject by declared length before the body is read into memory. */
export const tooLarge = (req: Request, maxBytes: number) =>
  Number(req.headers.get("content-length") ?? 0) > maxBytes + 64 * 1024; // multipart overhead
