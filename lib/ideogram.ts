// Ideogram client — LOCKED to Ideogram 4.0 Turbo (v4 API).
// One model only. Falls back to placeholder URLs if no key is configured,
// so the UI is fully testable without spending credits.

import { countIdeogramCall } from "./run-stats";

const IDEOGRAM_V4_URL = "https://api.ideogram.ai/v1/ideogram-v4/generate";

// The single model Stratège uses. Do not change without intent — cost depends on it.
const RENDERING_SPEED = "TURBO"; // 4.0 Turbo — ~$0.03 / image

export type IdeogramAspect = "ASPECT_4_5" | "ASPECT_1_1" | "ASPECT_9_16" | "ASPECT_16_9";

export interface ImageGenOptions {
  prompt: string;
  count?: number; // 1-3
  aspectRatio?: IdeogramAspect;
  // Ideogram v4 IGNORES `aspect_ratio` (verified 2026-12-01: every value returned
  // 2560x1440). The API wants `resolution`, one of a fixed list (e.g. 1792x2240 =
  // 4:5, 2048x2048 = 1:1, 1440x2560 = 9:16). Opt-in so the default pipeline's
  // behaviour is unchanged; poster mode passes it.
  resolution?: string;
}

// 4:5 / 1:1 / 9:16 / 16:9 → a resolution the v4 API accepts.
export const V4_RESOLUTION: Record<IdeogramAspect, string> = {
  ASPECT_4_5: "1792x2240",
  ASPECT_1_1: "2048x2048",
  ASPECT_9_16: "1440x2560",
  ASPECT_16_9: "2560x1440",
};

export interface ImageGenResult {
  urls: string[];
  fallback: boolean;
  reason?: string;
}

// Map our legacy aspect tokens to v3's "WxH" format.
const ASPECT_V3: Record<string, string> = {
  ASPECT_4_5: "4x5",
  ASPECT_1_1: "1x1",
  ASPECT_9_16: "9x16",
  ASPECT_16_9: "16x9",
};

function placeholders(prompt: string, count: number): string[] {
  const seed = encodeURIComponent(prompt.slice(0, 60));
  return Array.from({ length: count }).map(
    (_, i) => `https://picsum.photos/seed/${seed}-${i}/1080/1350`
  );
}

export async function generateImages(
  opts: ImageGenOptions
): Promise<ImageGenResult> {
  const count = Math.min(Math.max(opts.count ?? 3, 1), 3);
  const aspect = ASPECT_V3[opts.aspectRatio ?? "ASPECT_4_5"] ?? "4x5";

  if (!process.env.IDEOGRAM_API_KEY) {
    return {
      urls: placeholders(opts.prompt, count),
      fallback: true,
      reason: "IDEOGRAM_API_KEY not set",
    };
  }

  countIdeogramCall(); // budget guard + stats (throws IdeogramBudgetError at the limit)
  try {
    // v4 generate expects multipart/form-data and uses `text_prompt`.
    const form = new FormData();
    form.append("text_prompt", opts.prompt);
    form.append("rendering_speed", RENDERING_SPEED);
    form.append("aspect_ratio", aspect);
    if (opts.resolution) form.append("resolution", opts.resolution);
    form.append("num_images", String(count));

    const res = await fetch(IDEOGRAM_V4_URL, {
      method: "POST",
      headers: {
        // Do NOT set Content-Type — fetch sets the multipart boundary.
        "Api-Key": process.env.IDEOGRAM_API_KEY,
      },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return {
        urls: placeholders(opts.prompt, count),
        fallback: true,
        reason: `Ideogram ${res.status}: ${body.slice(0, 200)}`,
      };
    }

    const data = await res.json();
    const urls: string[] = (data?.data ?? [])
      .map((d: { url?: string }) => d.url)
      .filter((u: unknown): u is string => typeof u === "string" && !!u);

    if (urls.length === 0) {
      return {
        urls: placeholders(opts.prompt, count),
        fallback: true,
        reason: "Ideogram returned no urls",
      };
    }
    return { urls, fallback: false };
  } catch (e: unknown) {
    return {
      urls: placeholders(opts.prompt, count),
      fallback: true,
      reason: e instanceof Error ? e.message : "Image gen failed",
    };
  }
}

const IDEOGRAM_V4_REMIX_URL = "https://api.ideogram.ai/v1/ideogram-v4/remix";

export interface RemixOptions {
  prompt: string;
  imageBuffer: Buffer;
  imageWeight?: number; // 1-100; lower = freer reinterpretation. ~60-75 keeps product.
  aspectRatio?: IdeogramAspect;
  resolution?: string; // see ImageGenOptions.resolution
}

// Remix keeps the user's REAL product (from the uploaded photo) while rendering
// a new ad background + native text from the prompt. Same fallback behaviour as
// generateImages so dev works without a key.
export async function remixImage(
  opts: RemixOptions
): Promise<ImageGenResult> {
  const aspect = ASPECT_V3[opts.aspectRatio ?? "ASPECT_1_1"] ?? "1x1";

  if (!process.env.IDEOGRAM_API_KEY) {
    return {
      urls: placeholders(opts.prompt, 1),
      fallback: true,
      reason: "IDEOGRAM_API_KEY not set",
    };
  }

  countIdeogramCall();
  try {
    const form = new FormData();
    form.append(
      "image",
      new Blob([new Uint8Array(opts.imageBuffer)], { type: "image/jpeg" }),
      "product.jpg"
    );
    form.append("text_prompt", opts.prompt);
    form.append("image_weight", String(opts.imageWeight ?? 68));
    form.append("rendering_speed", RENDERING_SPEED);
    form.append("aspect_ratio", aspect);
    if (opts.resolution) form.append("resolution", opts.resolution);
    form.append("num_images", "1");

    const res = await fetch(IDEOGRAM_V4_REMIX_URL, {
      method: "POST",
      headers: { "Api-Key": process.env.IDEOGRAM_API_KEY },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return {
        urls: placeholders(opts.prompt, 1),
        fallback: true,
        reason: `Ideogram remix ${res.status}: ${body.slice(0, 200)}`,
      };
    }

    const data = await res.json();
    const urls: string[] = (data?.data ?? [])
      .map((d: { url?: string }) => d.url)
      .filter((u: unknown): u is string => typeof u === "string" && !!u);

    if (urls.length === 0) {
      return {
        urls: placeholders(opts.prompt, 1),
        fallback: true,
        reason: "Ideogram remix returned no urls",
      };
    }
    return { urls, fallback: false };
  } catch (e: unknown) {
    return {
      urls: placeholders(opts.prompt, 1),
      fallback: true,
      reason: e instanceof Error ? e.message : "Remix failed",
    };
  }
}

// Backward-compat wrapper.
export async function generateImage(prompt: string): Promise<string[]> {
  const r = await generateImages({ prompt });
  return r.urls;
}
