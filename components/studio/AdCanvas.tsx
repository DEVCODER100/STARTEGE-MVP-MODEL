"use client";

import { useEffect, useState } from "react";
import type { Box, Layers } from "@/lib/text-overlay";

export interface Version {
  id: string;
  url: string;
  background?: string;
  layers?: Layers;
}

const ORDER = ["headline", "subhead", "logo", "button"] as const;
const REVEAL_MS = 3600;

const clip = (b: Box) => `inset(${b.y}% ${Math.max(0, 100 - b.x - b.w)}% ${Math.max(0, 100 - b.y - b.h)}% ${b.x}%)`;

// While the server works: white sheet, soft colour wash, rough layout and the real current step.
export function Placeholder({ step }: { step: string }) {
  return (
    <div className="relative aspect-[4/5] w-full max-w-[420px] overflow-hidden rounded bg-white shadow-elevated">
      <div className="ad-wash absolute inset-0" aria-hidden="true" />
      <div className="absolute inset-0 p-8" aria-hidden="true">
        <div className="h-6 w-3/4 rounded bg-ink/10" />
        <div className="mt-3 h-6 w-1/2 rounded bg-ink/10" />
        <div className="mx-auto mt-16 h-2/5 w-3/5 rounded-card bg-ink/5" />
        <div className="absolute bottom-8 left-8 h-4 w-24 rounded bg-ink/10" />
        <div className="absolute bottom-8 right-8 h-9 w-24 rounded-pill bg-ink/10" />
      </div>
      <p role="status" className="absolute inset-x-0 bottom-20 text-center text-sm font-medium text-ink">
        {step}…
      </p>
    </div>
  );
}

// "reveal": a new ad builds up (picture, then each text layer). "change": cross-fade from the
// previous version, so only the pixels that differ appear to move.
export default function AdCanvas({
  version,
  previous,
  motion,
  alt,
  onDone,
}: {
  version: Version;
  previous?: Version;
  motion: "reveal" | "change" | "none";
  alt: string;
  onDone: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const revealing = motion === "reveal" && !!version.background && !!version.layers;

  useEffect(() => {
    if (!revealing) return;
    const t = window.setTimeout(onDone, REVEAL_MS);
    return () => window.clearTimeout(t);
    // onDone is a state reset; restarting the timer on every parent render would stall it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealing]);

  return (
    <div className="w-full max-w-[420px]">
      <div className="relative overflow-hidden rounded bg-white shadow-elevated">
        {/* The finished ad sizes the frame and is what screen readers get. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={version.url}
          alt={alt}
          // An image already cached can finish before React attaches onLoad.
          ref={(el) => {
            if (el?.complete) setLoaded(true);
          }}
          onLoad={() => setLoaded(true)}
          className={`block w-full ${revealing ? "ad-final" : motion === "change" ? "ad-fade" : ""}`}
        />
        {motion === "change" && previous && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previous.url} alt="" className="ad-out absolute inset-0 h-full w-full object-cover" />
        )}
        {revealing && loaded && (
          <div className="ad-layers absolute inset-0" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={version.background} alt="" className="ad-picture absolute inset-0 h-full w-full" />
            {ORDER.filter((k) => version.layers![k]).map((k, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={k}
                src={version.url}
                alt=""
                className="ad-layer absolute inset-0 h-full w-full"
                style={{ clipPath: clip(version.layers![k]!), animationDelay: `${1 + i * 0.55}s` }}
              />
            ))}
          </div>
        )}
      </div>
      {revealing && (
        <button type="button" onClick={onDone} className="tap mt-2 text-sm text-muted underline underline-offset-4 hover:text-ink">
          Skip
        </button>
      )}
    </div>
  );
}
