"use client";

import { useRef } from "react";
import { Label, Pill } from "@/components/ui/primitives";
import {
  CATEGORIES, CATEGORY_LABELS, VIBES, IMAGERY_STYLES, IMAGERY_LABELS, FONT_STYLES, FONT_STYLE_LABELS,
  type VisualDna, type DnaField, type Category, type Vibe, type ImageryStyle, type FontStyleClass, type LightOrDark,
} from "@/lib/dna-types";

// Brand DNA review: everything the pipeline will use to look like THIS brand, on one screen.
// Every field shows where it came from; anything assumed/low-confidence is flagged and one click
// fixes it. A founder edit becomes source:"user" (never overwritten by a later re-read).

const SOURCE_LABEL: Record<string, string> = {
  logo: "from your logo", website: "from your website", render: "from your website", photo: "from your images",
  reference: "from your reference", chip: "your answer", assumed: "assumed — tap to fix", user: "set by you",
};

function Tag({ f }: { f: DnaField<unknown> }) {
  const weak = f.source === "assumed" || f.confidence === "low";
  return (
    <span className={`text-[11px] ${weak ? "font-medium text-accent" : "text-muted"}`}>
      {SOURCE_LABEL[f.source] ?? f.source}
      {!weak && f.confidence === "medium" ? " · medium" : ""}
    </span>
  );
}

const user = <T,>(value: T): DnaField<T> => ({ value, source: "user", confidence: "high" });

export default function DnaReview({
  dna, onChange, onLogoFile, busy,
}: {
  dna: VisualDna;
  onChange: (next: VisualDna) => void;
  onLogoFile: (file: File) => void;
  busy?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const set = (patch: Partial<VisualDna>) => onChange({ ...dna, ...patch });
  const setColor = (key: "primary" | "secondary" | "accent" | "neutral", hex: string) =>
    set({ palette: { ...dna.palette, [key]: user(hex.toUpperCase()) } });

  const swatches: { key: "primary" | "secondary" | "accent" | "neutral"; label: string }[] = [
    { key: "primary", label: "Main" },
    { key: "secondary", label: "Second" },
    { key: "accent", label: "Accent" },
    { key: "neutral", label: "Background" },
  ];

  return (
    <div className="mt-7 space-y-6">
      {dna.warnings.length > 0 && (
        <div className="rounded-card border border-accent/30 bg-accent-tint p-3 text-sm text-accent">
          {dna.warnings.map((w, i) => <p key={i}>{w}</p>)}
        </div>
      )}

      <div>
        <Label>Logo</Label>
        <div className="mt-2 flex items-center gap-4">
          <div className="flex h-16 w-28 items-center justify-center overflow-hidden rounded-card border border-rule bg-white">
            {dna.logo_url.value ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={dna.logo_url.value} alt="Logo" className="max-h-14 max-w-24 object-contain" />
            ) : (
              <span className="text-xs text-muted">No logo yet</span>
            )}
          </div>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onLogoFile(f); e.target.value = ""; }}
            />
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="text-sm text-strategy-deep underline underline-offset-4 hover:text-strategy disabled:opacity-50">
              {dna.logo_url.value ? "Replace with my logo" : "Upload my logo"}
            </button>
            <div><Tag f={dna.logo_url} /></div>
            <p className="mt-1 max-w-xs text-[11px] text-muted">Your logo also sets the colours below, and is drawn on your ads exactly as you upload it.</p>
          </div>
        </div>
      </div>

      <div>
        <Label>Colours {dna.palette.monochrome && <span className="normal-case text-muted">· black &amp; white brand</span>}</Label>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {swatches.map(({ key, label }) => {
            const f = dna.palette[key];
            return (
              <label key={key} className="block cursor-pointer">
                <span className="flex h-16 items-end overflow-hidden rounded-card border border-rule" style={{ background: f.value }}>
                  <input type="color" value={f.value.length === 7 ? f.value.toLowerCase() : "#000000"} onChange={(e) => setColor(key, e.target.value)} className="h-full w-full cursor-pointer opacity-0" aria-label={`${label} colour`} />
                </span>
                <span className="mt-1 block text-sm text-ink">{label} <span className="font-mono text-[11px] text-muted">{f.value}</span></span>
                <Tag f={f} />
              </label>
            );
          })}
        </div>
      </div>

      <Chips
        label="Look" field={dna.light_or_dark}
        options={[["light", "Light"], ["dark", "Dark"]] as [LightOrDark, string][]}
        onPick={(v) => set({ light_or_dark: user(v) })}
      />
      <Chips
        label="Headline style" field={dna.headline_font_style}
        options={FONT_STYLES.map((v) => [v, FONT_STYLE_LABELS[v]]) as [FontStyleClass, string][]}
        onPick={(v) => set({ headline_font_style: { ...user<FontStyleClass | null>(v), css_fonts: dna.headline_font_style.css_fonts } })}
        hint={dna.headline_font_style.css_fonts.length ? `Your site uses: ${dna.headline_font_style.css_fonts.slice(0, 3).join(", ")}` : undefined}
      />
      <Chips
        label="Imagery" field={dna.imagery_style}
        options={IMAGERY_STYLES.map((v) => [v, IMAGERY_LABELS[v]]) as [ImageryStyle, string][]}
        onPick={(v) => set({ imagery_style: user<ImageryStyle | null>(v) })}
      />
      <Chips
        label="Vibe" field={dna.vibe}
        options={VIBES.map((v) => [v, v.charAt(0).toUpperCase() + v.slice(1)]) as [Vibe, string][]}
        onPick={(v) => set({ vibe: user<Vibe | null>(v) })}
      />
      <div>
        <Label>
          Category {dna.category.needs_confirm && <span className="normal-case text-accent">· please confirm</span>}
        </Label>
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <Pill key={c} selected={dna.category.value === c} onClick={() => set({ category: { ...user<Category | null>(c), needs_confirm: false } })}>
              {CATEGORY_LABELS[c]}
            </Pill>
          ))}
        </div>
        <div className="mt-1"><Tag f={dna.category} /></div>
      </div>
    </div>
  );
}

function Chips<T extends string>({
  label, field, options, onPick, hint,
}: {
  label: string;
  field: DnaField<T | null>;
  options: [T, string][];
  onPick: (v: T) => void;
  hint?: string;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <Pill key={v} selected={field.value === v} onClick={() => onPick(v)}>{text}</Pill>
        ))}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3"><Tag f={field} />{hint && <span className="text-[11px] text-muted">{hint}</span>}</div>
    </div>
  );
}
