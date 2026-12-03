import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { readCapped, safeFetch } from "./net-guard";

const MAX_REMOTE_BYTES = 20 * 1024 * 1024;

// A file we stored locally: one plain filename, no sub-folders, no "..".
const LOCAL_GENERATED = /^\/generated\/(?!\.)[A-Za-z0-9_.-]+$/;

// Resolve a site-relative path and refuse anything that lands outside public/.
function publicPath(url: string): string {
  const root = resolve(process.cwd(), "public");
  const full = resolve(root, url.replace(/^[/\\]+/, ""));
  if (!full.startsWith(root + sep)) throw new Error("Path outside public/");
  return full;
}

/**
 * Store an image buffer and return a public URL.
 *  - When BLOB_READ_WRITE_TOKEN is set (production) → Vercel Blob.
 *  - Local dev fallback → public/generated/ (served statically by Next).
 */
export async function storeImage(
  buffer: Buffer,
  ext: "jpg" | "png" | "webp" = "jpg"
): Promise<string> {
  const filename = `stratege-${randomUUID()}.${ext}`;

  const CONTENT_TYPES: Record<string, string> = {
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    const blob = await put(`images/${filename}`, buffer, {
      access: "public",
      contentType: CONTENT_TYPES[ext] ?? "image/jpeg",
    });
    return blob.url;
  }

  // No blob token. On Vercel the filesystem is read-only — fail clearly.
  if (process.env.VERCEL) {
    throw new Error(
      "Image storage is not configured. Add a Vercel Blob store so BLOB_READ_WRITE_TOKEN is set, then redeploy."
    );
  }

  // Local dev only.
  const dir = join(process.cwd(), "public", "generated");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, filename), buffer);
  return `/generated/${filename}`;
}

/**
 * Best-effort delete of an image we stored (Vercel Blob or local /generated).
 * Never throws — cleanup failures shouldn't block the user-facing action.
 */
export async function deleteImage(url: string): Promise<void> {
  if (!url) return;
  try {
    if (url.includes(".blob.vercel-storage.com")) {
      const { del } = await import("@vercel/blob");
      await del(url);
      return;
    }
    if (LOCAL_GENERATED.test(url)) {
      const { unlink } = await import("node:fs/promises");
      await unlink(publicPath(url));
    }
  } catch {
    /* ignore */
  }
}

/**
 * SSRF guard: only allow image URLs that WE produced — local /generated paths
 * or Vercel Blob URLs. Anything else (arbitrary http hosts) is rejected before
 * we ever fetch it server-side.
 */
export function isAllowedImageUrl(url: string): boolean {
  if (!url) return false;
  if (LOCAL_GENERATED.test(url)) return true;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    return u.hostname.endsWith(".blob.vercel-storage.com");
  } catch {
    return false;
  }
}

/**
 * Load an image into a Buffer. Handles both remote URLs (http/https) and
 * local public paths (e.g. "/generated/xyz.jpg"). Remote URLs go through the
 * SSRF guard (public hosts only, every redirect re-checked); local paths can
 * never leave public/.
 */
export async function loadImageBuffer(url: string): Promise<Buffer> {
  if (/^https?:\/\//i.test(url)) {
    const res = await safeFetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`Failed to fetch image (${res.status})`);
    const body = await readCapped(res, MAX_REMOTE_BYTES + 1);
    if (body.length > MAX_REMOTE_BYTES) throw new Error("Image too large");
    return body;
  }
  return readFile(publicPath(url));
}
