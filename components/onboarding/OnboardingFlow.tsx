"use client";

import { send } from "@/lib/client-fetch";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { DeskButton, Label, Pill } from "@/components/ui/primitives";
import DnaReview from "@/components/onboarding/DnaReview";
import { CATEGORIES, CATEGORY_LABELS, VIBES, type VisualDna, type DnaChips, type Category, type Vibe } from "@/lib/dna-types";

type Profile = {
  brand_name?: string;
  website?: string;
  product?: string;
  industry?: string;
  target_audience?: string;
  goal?: string;
  usp?: string;
  platforms?: string[];
  content_style?: string;
  brand_colors?: string;
  logo_url?: string;
  visual_dna?: VisualDna;
  visual_dna_confirmed?: boolean;
  onboarding_complete?: boolean;
};

const chapters = ["Import", "Review", "Business", "Audience", "Voice & visual", "First post"];
const goals = ["Get more sales", "Build awareness", "Launch something", "Grow an audience"];
const audiences = ["Local customers", "Online shoppers", "Founders", "Small businesses", "Working professionals", "Creators"];
const platforms = ["Instagram", "LinkedIn", "Twitter / X", "Facebook", "WhatsApp", "YouTube"];
const tones = ["Warm", "Clear", "Bold", "Playful", "Expert", "Candid", "Premium", "Minimal"];

export default function OnboardingFlow() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<Profile>({});
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTones, setSelectedTones] = useState<string[]>([]);
  const [dna, setDna] = useState<VisualDna | null>(null);
  const [rescue, setRescue] = useState<string[]>([]); // what to ask for when the site could not be read
  const [notice, setNotice] = useState<string | null>(null);
  const [chips, setChips] = useState<DnaChips>({});
  const [showChips, setShowChips] = useState(false);

  useEffect(() => {
    fetch("/api/brand", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        const current = data.profile || {};
        if (current.onboarding_complete) {
          router.replace("/dashboard");
          return;
        }
        setProfile(current);
        setUrl(current.website || "");
        setSelectedTones(current.content_style ? current.content_style.split(",").map((item: string) => item.trim()) : []);
        if (current.website || current.product) setStep(1);
      })
      .finally(() => setBusy(false));
  }, [router]);

  const save = async (patch: Partial<Profile>) => {
    const response = await send("/api/brand/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not save");
    setProfile(data.profile || { ...profile, ...patch });
  };

  // Upload an image through the existing upload route → hosted URL.
  const uploadImage = async (file: File): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    const response = await send("/api/upload", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok || !data.url) throw new Error(data.error || "Upload failed.");
    return data.url as string;
  };

  // Merge founder-supplied input (logo / screenshot / chips) into the current DNA draft.
  const applyInput = async (input: { logoUrl?: string; screenshotUrl?: string; chips?: DnaChips }): Promise<VisualDna> => {
    const response = await send("/api/brand/dna", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft: dna ?? undefined, ...input }),
    });
    const data = await response.json();
    if (!response.ok || !data.dna) throw new Error(data.error || "Could not read that.");
    setDna(data.dna);
    return data.dna as VisualDna;
  };

  const withBusy = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const onLogoFile = (file: File) => withBusy(async () => {
    const url = await uploadImage(file);
    await applyInput({ logoUrl: url });
    setNotice("Logo read — colours updated from it.");
  });
  const onScreenshotFile = (file: File) => withBusy(async () => {
    const url = await uploadImage(file);
    await applyInput({ screenshotUrl: url });
    setNotice("Screenshot read — we filled in what we could see.");
    setStep(1);
  });
  const continueWithChips = () => withBusy(async () => {
    await applyInput({ chips });
    setNotice("Based on your answers — these colours are a starting point, please adjust them.");
    setStep(1);
  });

  const importBrand = async () => {
    if (!url.trim()) {
      setStep(2);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await send("/api/brand/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "We could not read that website.");
      const found = data.data || {};
      setDna(data.dna || null);
      if (data.outcome === "blocked" || data.outcome === "empty" || data.outcome === "error") {
        // Not bypassed: ask the founder for a logo, a screenshot, or two quick answers instead.
        setRescue(Array.isArray(data.rescue) && data.rescue.length ? data.rescue : ["logo", "screenshot", "chips"]);
        setNotice(
          data.outcome === "blocked"
            ? "That site doesn’t allow automatic reading, so we won’t force it. Upload your logo or a screenshot of your homepage, or answer two quick questions."
            : "We couldn’t read that site. Upload your logo or a screenshot of your homepage, or answer two quick questions."
        );
        await save({ website: found.url || url.trim() });
        return;
      }
      setRescue([]);
      await save({
        website: found.url || url.trim(),
        brand_name: found.brand_name || profile.brand_name,
        product: found.product || profile.product,
        brand_colors: found.brand_colors || profile.brand_colors,
      });
      setStep(1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "We could not read that website.");
    } finally {
      setBusy(false);
    }
  };

  // "I don't have a website yet" → start from an empty draft + two quick questions.
  const startWithoutSite = () => withBusy(async () => {
    await applyInput({});
    setRescue(["chips"]);
    setShowChips(true);
    setNotice("No website — no problem. Upload your logo if you have one, or answer two quick questions.");
  });

  // Founder confirmed the Brand DNA → write it, plus the legacy columns the rest of the app reads.
  const confirmDna = async () => {
    if (!dna) {
      setStep(2);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const p = dna.palette;
      const patch: Partial<Profile> = {
        brand_colors: [p.primary.value, p.secondary.value, p.accent.value, p.neutral.value].join(", "),
        visual_dna: { ...dna, confirmed_at: new Date().toISOString() },
        visual_dna_confirmed: true,
      };
      if (dna.category.value) (patch as Record<string, unknown>).industry = CATEGORY_LABELS[dna.category.value];
      if (dna.logo_url.value && (dna.logo_url.source === "logo" || dna.logo_url.source === "user")) patch.logo_url = dna.logo_url.value;
      await save(patch);
      setStep(2);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save your brand.");
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    await save({ onboarding_complete: true });
    router.push("/dashboard");
    router.refresh();
  };

  if (busy && step === 0) return <div className="py-24 text-sm text-muted">Reading your saved progress…</div>;

  return (
    <div className="w-full">
      <Progress step={step} />
      <AnimatePresence mode="wait">
        <motion.section
          key={step}
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="mt-9"
        >
          {step === 0 && (
            <>
              <Label>Start from what already exists</Label>
              <h1 className="mt-1 font-display text-4xl leading-tight text-ink">Bring your website. We’ll draft the brand memory.</h1>
              <p className="mt-3 text-muted">You will correct what we find—not fill twelve empty boxes.</p>
              <label className="mt-7 block">
                <span className="text-sm font-medium text-ink">Website URL</span>
                <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://yourbrand.com" className="mt-2 h-12 w-full rounded-card border border-rule bg-white px-4 text-ink outline-none focus:border-strategy focus:shadow-focus" />
              </label>
              {error && <p className="mt-3 rounded-card border border-accent/30 bg-accent-tint p-3 text-sm text-ink">{error}</p>}
              {notice && <p className="mt-3 rounded-card border border-rule bg-white p-3 text-sm text-ink">{notice}</p>}
              <DeskButton onClick={importBrand} disabled={busy} size="lg" className="mt-6 w-full">{busy ? "Reading your brand…" : "Read my brand"}</DeskButton>

              {rescue.length > 0 && (
                <div className="mt-6 rounded-card border border-rule bg-white p-4">
                  <Label>Or help us see your brand</Label>
                  <div className="mt-3 flex flex-wrap gap-3 text-sm">
                    <label className="cursor-pointer rounded border border-rule px-3 py-2 hover:border-strategy">
                      Upload my logo
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) onLogoFile(f); e.target.value = ""; }} />
                    </label>
                    <label className="cursor-pointer rounded border border-rule px-3 py-2 hover:border-strategy">
                      Upload a homepage screenshot
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) onScreenshotFile(f); e.target.value = ""; }} />
                    </label>
                    <button type="button" onClick={() => setShowChips((v) => !v)} className="rounded border border-rule px-3 py-2 hover:border-strategy">Answer two quick questions</button>
                  </div>
                  {showChips && (
                    <div className="mt-4 space-y-4">
                      <div><Label>Is your brand look…</Label><div className="mt-2 flex gap-2">{(["light", "dark"] as const).map((v) => <Pill key={v} selected={chips.look === v} onClick={() => setChips({ ...chips, look: v })}>{v === "light" ? "Light" : "Dark"}</Pill>)}</div></div>
                      <div><Label>Vibe</Label><div className="mt-2 flex flex-wrap gap-2">{VIBES.map((v) => <Pill key={v} selected={chips.vibe === v} onClick={() => setChips({ ...chips, vibe: v as Vibe })}>{v.charAt(0).toUpperCase() + v.slice(1)}</Pill>)}</div></div>
                      <div><Label>What do you sell?</Label><div className="mt-2 flex flex-wrap gap-2">{CATEGORIES.map((c) => <Pill key={c} selected={chips.category === c} onClick={() => setChips({ ...chips, category: c as Category })}>{CATEGORY_LABELS[c]}</Pill>)}</div></div>
                      <DeskButton onClick={continueWithChips} disabled={busy || !(chips.look || chips.vibe || chips.category)} className="w-full">Continue</DeskButton>
                    </div>
                  )}
                </div>
              )}
              <button onClick={startWithoutSite} disabled={busy} className="mt-4 w-full text-sm text-muted underline underline-offset-4 hover:text-ink">I don’t have a website yet</button>
            </>
          )}

          {step === 1 && (
            <>
              <Label>Here’s what we found</Label>
              <h1 className="mt-1 font-display text-4xl leading-tight text-ink">Your brand, on one screen.</h1>
              <p className="mt-3 text-muted">Fix anything that is off — one click each. Highlighted items are guesses.</p>
              <div className="mt-6 overflow-hidden rounded-card border border-rule bg-rule">
                {[
                  ["Brand", profile.brand_name || "Not found"],
                  ["What you sell", profile.product || "Not found"],
                  ["Website", profile.website || "Not provided"],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-5 bg-white p-4">
                    <Label>{label}</Label><span className="max-w-[65%] text-right text-sm text-ink">{value}</span>
                  </div>
                ))}
              </div>
              {notice && <p className="mt-4 rounded-card border border-rule bg-white p-3 text-sm text-ink">{notice}</p>}
              {dna ? (
                <DnaReview dna={dna} onChange={setDna} onLogoFile={onLogoFile} busy={busy} />
              ) : (
                <p className="mt-6 text-sm text-muted">We’ll choose colours together later.</p>
              )}
              {error && <p className="mt-3 rounded-card border border-accent/30 bg-accent-tint p-3 text-sm text-ink">{error}</p>}
              <div className="mt-6 flex gap-3"><DeskButton variant="ghost" onClick={() => setStep(0)}>Back</DeskButton><DeskButton className="flex-1" onClick={confirmDna} disabled={busy}>{busy ? "Saving…" : "Looks right — continue"}</DeskButton></div>
            </>
          )}

          {step === 2 && (
            <>
              <Label>Chapter · Business</Label>
              <h1 className="mt-1 font-display text-4xl leading-tight text-ink">What are you building, and what matters now?</h1>
              <div className="mt-7 space-y-4">
                <Field label="Product or service" value={profile.product || ""} onChange={(product) => setProfile({ ...profile, product })} placeholder="One clear sentence" />
                <Field label="Why should someone choose you?" value={profile.usp || ""} onChange={(usp) => setProfile({ ...profile, usp })} placeholder="The strongest difference" />
                <div><Label>Current goal</Label><div className="mt-2 flex flex-wrap gap-2">{goals.map((goal) => <Pill key={goal} selected={profile.goal === goal} onClick={() => setProfile({ ...profile, goal })}>{goal}</Pill>)}</div></div>
              </div>
              <Nav back={() => setStep(profile.website ? 1 : 0)} next={async () => { await save({ product: profile.product, usp: profile.usp, goal: profile.goal }); setStep(3); }} />
            </>
          )}

          {step === 3 && (
            <>
              <Label>Chapter · Audience</Label>
              <h1 className="mt-1 font-display text-4xl leading-tight text-ink">Who are you talking to, and where?</h1>
              <div className="mt-7">
                <Field label="Describe the ideal customer" value={profile.target_audience || ""} onChange={(target_audience) => setProfile({ ...profile, target_audience })} placeholder="Who they are, what they want, what gets in the way" />
                <Label>Quick audience signals</Label>
                <div className="mt-2 flex flex-wrap gap-2">{audiences.map((audience) => <Pill key={audience} onClick={() => setProfile({ ...profile, target_audience: audience })} selected={profile.target_audience === audience}>{audience}</Pill>)}</div>
                <div className="mt-6"><Label>Publishing platforms</Label><div className="mt-2 flex flex-wrap gap-2">{platforms.map((platform) => <Pill key={platform} selected={(profile.platforms || []).includes(platform.toLowerCase())} onClick={() => {
                  const value = platform.toLowerCase();
                  const current = profile.platforms || [];
                  setProfile({ ...profile, platforms: current.includes(value) ? current.filter((item) => item !== value) : [...current, value] });
                }}>{platform}</Pill>)}</div></div>
              </div>
              <Nav back={() => setStep(2)} next={async () => { await save({ target_audience: profile.target_audience, platforms: profile.platforms }); setStep(4); }} />
            </>
          )}

          {step === 4 && (
            <>
              <Label>Chapter · Voice & visual identity</Label>
              <h1 className="mt-1 font-display text-4xl leading-tight text-ink">How should the brand feel?</h1>
              <p className="mt-3 text-muted">Choose a few traits. The image studio and writing system will carry them forward.</p>
              <div className="mt-7 flex flex-wrap gap-2">{tones.map((tone) => <Pill key={tone} selected={selectedTones.includes(tone)} onClick={() => setSelectedTones(selectedTones.includes(tone) ? selectedTones.filter((item) => item !== tone) : [...selectedTones, tone])}>{tone}</Pill>)}</div>
              <Nav back={() => setStep(3)} next={async () => { await save({ content_style: selectedTones.join(", ") }); setStep(5); }} label="Create my first brief" />
            </>
          )}

          {step === 5 && (
            <div className="text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-strategy-tint text-strategy-deep">✓</span>
              <h1 className="mt-4 font-display text-4xl leading-tight text-ink">Your strategy desk is ready.</h1>
              <p className="mx-auto mt-3 max-w-lg text-muted">Your first conversation will already know the product, audience, goal, voice, and visual identity.</p>
              <div className="mt-7 rounded-artifact border border-rule bg-white text-left shadow-artifact">
                <div className="border-b border-rule bg-paper/45 px-4 py-3"><Label>First opportunity · ready to explore</Label></div>
                <div className="p-5"><Label>Recommended starting point</Label><p className="mt-2 font-display text-xl text-ink">Tell Stratège one thing that happened in the business this week.</p><p className="mt-2 text-sm text-muted">The desk will turn it into the best-fit post, campaign, or visual direction.</p></div>
              </div>
              <DeskButton onClick={finish} disabled={busy} size="lg" className="mt-7 w-full">{busy ? "Opening your desk…" : "Open my strategy desk"}</DeskButton>
            </div>
          )}
        </motion.section>
      </AnimatePresence>
    </div>
  );
}

function Progress({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1">
      {chapters.map((chapter, index) => (
        <div key={chapter} className="flex shrink-0 items-center gap-2">
          <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${index < step ? "bg-strategy text-white" : index === step ? "border border-strategy bg-strategy-tint text-strategy-deep" : "border border-rule bg-white text-muted"}`}>{index < step ? "✓" : index + 1}</span>
          <span className={`hidden text-xs sm:block ${index === step ? "font-medium text-ink" : "text-muted"}`}>{chapter}</span>
          {index < chapters.length - 1 && <span className={`h-px w-4 ${index < step ? "bg-strategy" : "bg-rule"}`} />}
        </div>
      ))}
    </div>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="block"><Label>{label}</Label><textarea value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} rows={2} className="mt-2 w-full rounded-card border border-rule bg-white p-4 text-sm text-ink outline-none placeholder:text-muted focus:border-strategy focus:shadow-focus" /></label>;
}

function Nav({ back, next, label = "Continue" }: { back: () => void; next: () => void | Promise<void>; label?: string }) {
  return <div className="mt-7 flex gap-3"><DeskButton variant="ghost" onClick={back}>Back</DeskButton><DeskButton className="flex-1" onClick={next}>{label}</DeskButton></div>;
}
