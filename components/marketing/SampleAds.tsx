// TODO: replace these made-up samples with real product screenshots and real
// generated ads. Use only files supplied by the owner.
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
];

function Art({ s }: { s: Sample }) {
  const shape = (className: string) => <span className={className} style={{ background: s.pop }} />;
  return (
    <div
      role="img"
      aria-label={`Sample ad for ${s.brand}: ${s.line}. ${s.note}.`}
      className="relative flex aspect-[4/5] w-full flex-col overflow-hidden p-4"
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

export function HeroSample() {
  return (
    <figure className="w-full max-w-[260px]">
      <Art s={SAMPLES[0]} />
      <figcaption className="mt-2 text-sm text-muted">Sample ad for a made-up business</figcaption>
    </figure>
  );
}

// Compact grid: 2 across on phones and tablets, 4 on desktop. The first sample is the hero's.
export function SampleAds() {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {SAMPLES.slice(1).map((s) => (
        <li key={s.brand}>
          <Art s={s} />
        </li>
      ))}
    </ul>
  );
}
