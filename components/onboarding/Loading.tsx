"use client";

import { useEffect, useState } from "react";

// The mark from components/ui/Logo.tsx: same paths, stroke and colours.
const STROKE = { strokeWidth: 4.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function LogoLoader({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="overflow-visible text-ink">
      <g className="mark-lift">
        <path className="mark-black" d="M5 15 L16 5 L27 15" stroke="currentColor" {...STROKE} />
        <path className="mark-orange" d="M5 25 L16 15 L27 25" stroke="rgb(var(--accent))" {...STROKE} />
      </g>
    </svg>
  );
}

/** Light lines for long waits. They describe no step and claim no progress. */
export function WaitingLines({ lines }: { lines: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => n + 1), 4000);
    return () => clearInterval(t);
  }, []);
  return <p aria-hidden className="mt-1 text-sm text-muted">{lines[i % lines.length]}</p>;
}

export function Loading({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="flex flex-col items-center py-6 text-center">
      <LogoLoader />
      <p role="status" className="mt-4 font-medium text-ink">{title}</p>
      <WaitingLines lines={lines} />
    </div>
  );
}
