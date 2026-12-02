"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

// Placeholder ads, to be replaced with real Stratège output before launch.
// These are ad artwork, so they keep their own colours, not the interface tokens.
type Sample = {
  layout: "stack" | "centre" | "split" | "price";
  bg: string;
  fg: string;
  pop: string;
  brand: string;
  line: string;
  note: string;
};

const SAMPLES: Sample[] = [
  { layout: "stack", bg: "#1E3A5F", fg: "#F0E6D2", pop: "#E8A15B", brand: "Nivaasa", line: "Indigo, printed by hand", note: "New bedcovers" },
  { layout: "centre", bg: "#F4D35E", fg: "#1F1A17", pop: "#C8452D", brand: "Chai Adda", line: "Rain outside. Chai inside.", note: "Open till 11" },
  { layout: "price", bg: "#E9F0E4", fg: "#1F3B2C", pop: "#3C7A52", brand: "Leaf & Loaf", line: "Sourdough, baked today", note: "₹180" },
  { layout: "split", bg: "#F6D9D5", fg: "#4A1E2B", pop: "#9C3D54", brand: "Studio Mira", line: "Bridal trials now booking", note: "Weekends" },
  { layout: "stack", bg: "#17202A", fg: "#F2F4F5", pop: "#4FC3B0", brand: "Pedal Works", line: "Your cycle, serviced in a day", note: "Pick-up included" },
  { layout: "centre", bg: "#5B2A86", fg: "#FBF3FF", pop: "#FFC857", brand: "Tiny Steps", line: "Dance classes for ages 4 to 8", note: "First class free" },
  { layout: "split", bg: "#DCE8F5", fg: "#102A43", pop: "#2F6FB0", brand: "ClearView", line: "Eye tests without the wait", note: "Book online" },
  { layout: "price", bg: "#3B2418", fg: "#F8E9D6", pop: "#D98E4A", brand: "Mitti Pots", line: "Clay cookware for slow food", note: "From ₹450" },
];

const SLOTS = 4;

function Art({ s, fade = true }: { s: Sample; fade?: boolean }) {
  const shape = (className: string) => <span className={className} style={{ background: s.pop }} />;
  return (
    <div
      role="img"
      aria-label={`Sample ad for ${s.brand}: ${s.line}. ${s.note}.`}
      className={`${fade ? "sample-in " : ""}relative flex aspect-[4/5] w-full flex-col overflow-hidden p-4`}
      style={{ background: s.bg, color: s.fg }}
    >
      {s.layout === "stack" && (
        <>
          <span className="text-xs">{s.brand}</span>
          <span className="mt-3 text-xl font-semibold leading-tight">{s.line}</span>
          {shape("mt-auto mb-3 h-1/3 w-full rounded-t-full")}
          <span className="text-xs">{s.note}</span>
        </>
      )}
      {s.layout === "centre" && (
        <div className="flex h-full flex-col items-center justify-center text-center">
          {shape("mb-4 h-16 w-16 rounded-full")}
          <span className="text-lg font-semibold leading-tight">{s.line}</span>
          <span className="mt-3 text-xs">{s.brand}</span>
          <span className="text-xs">{s.note}</span>
        </div>
      )}
      {s.layout === "split" && (
        <>
          {shape("absolute inset-x-0 top-0 h-[46%]")}
          <span className="mt-auto text-lg font-semibold leading-tight">{s.line}</span>
          <span className="mt-3 flex justify-between gap-2 text-xs"><span>{s.brand}</span><span>{s.note}</span></span>
        </>
      )}
      {s.layout === "price" && (
        <>
          <span className="text-xs">{s.brand}</span>
          {shape("my-auto h-2/5 w-3/5 self-end rounded-l-full")}
          <span className="text-lg font-semibold leading-tight">{s.line}</span>
          <span className="mt-2 text-2xl font-semibold">{s.note}</span>
        </>
      )}
    </div>
  );
}

// Hero: three overlapping cards. Phones and tablets show only the top one.
const HERO_BACK = [
  { s: SAMPLES[1], place: "-rotate-6 -translate-x-10" },
  { s: SAMPLES[3], place: "rotate-6 translate-x-10" },
];
const HERO_CARD = "overflow-hidden rounded-card shadow-[0_18px_40px_-20px_rgb(10_10_10/0.35)]";

export function HeroSampleStack() {
  return (
    <figure className="sample-in mx-auto w-full max-w-[260px]">
      <div className="relative">
        {HERO_BACK.map(({ s, place }) => (
          <div key={s.brand} className={`absolute inset-0 hidden lg:block ${place} ${HERO_CARD}`}>
            <Art s={s} fade={false} />
          </div>
        ))}
        <div className={`relative ${HERO_CARD}`}>
          <Art s={SAMPLES[0]} fade={false} />
        </div>
      </div>
      <figcaption className="mt-5 text-center text-sm text-muted">Sample ad</figcaption>
    </figure>
  );
}

export function SampleAds() {
  const prefersReduced = useReducedMotion();
  // Unknown on the server, so apply it only after mount to keep hydration matching.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const reduce = mounted && prefersReduced;
  const [paused, setPaused] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (reduce || paused) return;
    const id = setInterval(() => setTick((t) => t + 1), 3500);
    return () => clearInterval(id);
  }, [reduce, paused]);

  // One box changes per tick: slot i alternates between sample i and sample i + SLOTS.
  const shown = Array.from({ length: SLOTS }, (_, i) => {
    const changes = Math.floor((tick + SLOTS - 1 - i) / SLOTS);
    return SAMPLES[(i + (changes % 2) * SLOTS) % SAMPLES.length];
  });

  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {shown.map((s, i) => (
          <li key={i}>
            <Art key={s.brand} s={s} />
            <p className="mt-2 text-sm text-muted">Sample</p>
          </li>
        ))}
      </ul>
      {!reduce && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="mt-4 rounded border border-rule px-3 py-2 text-sm hover:border-ink/40"
        >
          {paused ? "Play samples" : "Pause samples"}
        </button>
      )}
    </div>
  );
}
