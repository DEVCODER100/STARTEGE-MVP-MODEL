"use client";

import { send } from "@/lib/client-fetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DeskButton, Label, Pill } from "@/components/ui/primitives";
import { buildPlan } from "@/lib/onboarding-plan";
import { PENDING_LINK_KEY } from "@/lib/pending-link";
import type { Goal, Offer } from "@/lib/ad-brief-v3";

// Sign up → business → correct → goal → offer → plan → first ad.
// Progress lives in localStorage (per user), so a refresh resumes the same step and
// never makes a second ad: the request id is saved BEFORE generating.

type Step = "business" | "confirm" | "goal" | "offer" | "plan" | "ad";
interface Facts { name: string; product: string; customer: string; location: string }
interface Ad {
  url: string;
  state: { styleId: string } & Record<string, unknown>;
  headline: string;
  caption: string;
  cta: string;
  warnings: string[];
  mock: boolean;
}
interface Saved {
  step: Step;
  mode: "link" | "text";
  url: string;
  text: string;
  facts: Facts;
  website: string | null;
  colors: string[];
  goal: Goal | null;
  offer: Offer;
  requestId: string | null;
  ad: Ad | null;
  usedStyles: string[];
  startedAt: number;
}

const EMPTY: Saved = {
  step: "business", mode: "link", url: "", text: "", facts: { name: "", product: "", customer: "", location: "" },
  website: null, colors: [], goal: null, offer: {}, requestId: null, ad: null, usedStyles: [], startedAt: 0,
};
const ORDER: Step[] = ["business", "confirm", "goal", "offer", "plan", "ad"];
const GOALS: [Goal, string, string][] = [
  ["sales", "Sales", "Get people to buy"],
  ["launch", "Launch", "Announce something new"],
  ["enquiries", "Enquiries", "Get calls and messages"],
  ["followers", "Followers", "Grow your audience"],
];
const REASONS = ["layout", "text", "image", "off-brand"];

const post = (url: string, body: unknown) =>
  send(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const track = (type: string, metadata?: Record<string, string | number | boolean>) => {
  post("/api/events", { type, metadata }).catch(() => undefined);
};

export default function FirstAdFlow() {
  const router = useRouter();
  const [s, setS] = useState<Saved>(EMPTY);
  const [storageKey, setStorageKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // loading message
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Offer & { cta?: string }>({});
  const [feedback, setFeedback] = useState<"yes" | "no" | "sent" | null>(null);
  const working = useRef(false); // blocks double clicks

  const patch = useCallback((p: Partial<Saved>) => setS((cur) => ({ ...cur, ...p })), []);

  useEffect(() => {
    (async () => {
      try {
        const data = await (await send("/api/brand", { cache: "no-store" })).json();
        if (data.profile?.onboarding_complete) return router.replace("/dashboard");
        const key = `stratege.firstad.${data.user?.id ?? "me"}`;
        let saved: Saved | null = null;
        try { saved = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { /* ignore */ }
        let link: string | null = null; // typed on the landing page
        try { link = sessionStorage.getItem(PENDING_LINK_KEY); } catch { /* ignore */ }
        if (saved) setS({ ...EMPTY, ...saved, ...(link && (saved.step ?? "business") === "business" ? { url: link, mode: "link" as const } : {}) });
        else {
          setS({ ...EMPTY, startedAt: Date.now(), url: link ?? data.profile?.website ?? "" });
          track("onboarding_started");
        }
        setStorageKey(key);
      } catch {
        setError("We couldn't load your account. Refresh the page.");
      }
    })();
  }, [router]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(s));
      sessionStorage.removeItem(PENDING_LINK_KEY); // now part of the saved progress
    } catch { /* private window */ }
  }, [s, storageKey]);

  const go = (step: Step) => {
    setError(null);
    if (ORDER.indexOf(step) > ORDER.indexOf(s.step)) track("onboarding_step", { step: s.step });
    patch({ step });
  };

  const run = async (message: string, fn: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(message);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      working.current = false;
      setBusy(null);
    }
  };

  const readBusiness = () =>
    run("Reading your business…", async () => {
      const res = await post("/api/onboarding/read", s.mode === "link" ? { url: s.url } : { text: s.text });
      const data = await res.json();
      if (!res.ok) {
        if (data.useText) patch({ mode: "text" });
        throw new Error(data.error || "We couldn't read that.");
      }
      patch({ facts: data.facts, website: data.website, colors: data.colors ?? [], step: "confirm" });
      track("onboarding_step", { step: "business", via: s.mode });
    });

  const saveProfile = async (body: Record<string, unknown>) => {
    const res = await post("/api/brand/update", body);
    if (!res.ok) throw new Error("We couldn't save that. Try again.");
  };

  const confirmFacts = () =>
    run("Saving…", async () => {
      const f = s.facts;
      await saveProfile({
        brand_name: f.name, product: f.product, target_audience: f.customer, city: f.location,
        ...(s.website ? { website: s.website } : {}),
        ...(s.colors.length ? { brand_colors: s.colors.join(", ") } : {}),
      });
      track("onboarding_step", { step: "confirm" });
      patch({ step: "goal" });
    });

  const makeAd = useCallback(
    (requestId: string) =>
      run("Making your ad… this can take a minute.", async () => {
        const res = await post("/api/onboarding/ad", {
          requestId, facts: s.facts, goal: s.goal, offer: s.offer, colors: s.colors, avoidStyles: s.usedStyles.slice(0, 8),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "We couldn't make your ad. Try again.");
        if (!s.usedStyles.length) track("onboarding_step", { step: "first_ad", seconds: Math.round((Date.now() - s.startedAt) / 1000) });
        patch({ ad: data, requestId: null, usedStyles: [data.state.styleId, ...s.usedStyles] });
        setFeedback(null);
        setEditing(false);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.facts, s.goal, s.offer, s.colors, s.usedStyles, s.startedAt]
  );

  const startAd = () => {
    const requestId = crypto.randomUUID();
    patch({ step: "ad", requestId, ad: null });
    void makeAd(requestId);
  };

  // Resume: a refresh while generating re-asks with the SAME request id.
  const resumed = useRef(false);
  useEffect(() => {
    if (!storageKey || resumed.current) return;
    resumed.current = true;
    if (s.step === "ad" && !s.ad && s.requestId) void makeAd(s.requestId);
  }, [storageKey, s.step, s.ad, s.requestId, makeAd]);

  const download = () =>
    run("Preparing your download…", async () => {
      const blob = await (await send(s.ad!.url)).blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${(s.facts.name || "ad").replace(/[^\w-]+/g, "-").toLowerCase()}-ad.jpg`;
      a.click();
      URL.revokeObjectURL(a.href);
      track("image_downloaded", { styleId: s.ad!.state.styleId });
    });

  const applyEdit = () =>
    run("Updating the text…", async () => {
      const { cta, ...offer } = draft;
      const res = await post("/api/onboarding/edit", { state: s.ad!.state, offer, cta: cta ?? s.ad!.cta });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "We couldn't update the text.");
      patch({ offer, ad: { ...s.ad!, url: data.url, cta: cta ?? s.ad!.cta } });
      setEditing(false);
    });

  const sendFeedback = (answer: "yes" | "no", reason?: string) => {
    track("ad_feedback", { answer, styleId: s.ad?.state.styleId ?? "", ...(reason ? { reason } : {}) });
    setFeedback(answer === "no" && !reason ? "no" : "sent");
  };

  const finish = () =>
    run("Opening your dashboard…", async () => {
      await saveProfile({ onboarding_complete: true });
      try { if (storageKey) localStorage.removeItem(storageKey); } catch { /* ignore */ }
      router.push("/dashboard");
      router.refresh();
    });

  if (!storageKey) return <p className="py-24 text-sm text-muted">{error ?? "Loading…"}</p>;

  const index = ORDER.indexOf(s.step);
  const back = index > 0 && !busy ? () => go(ORDER[index - 1]) : null;
  const setFact = (k: keyof Facts, v: string) => patch({ facts: { ...s.facts, [k]: v } });
  const plan = s.goal ? buildPlan(s.facts, s.goal, s.offer) : null;

  return (
    <div className="w-full">
      <div className="mb-6 flex min-h-8 items-center justify-between">
        {back ? (
          <button onClick={back} className="tap -ml-2 px-2 py-1 text-sm text-muted hover:text-ink">← Back</button>
        ) : <span />}
        <span className="text-xs text-muted">Step {index + 1} of {ORDER.length}</span>
      </div>

      {error && <p role="alert" className="mb-4 rounded-card border border-red-600/30 p-3 text-sm text-red-700">{error}</p>}
      {busy && <p role="status" className="mb-4 flex items-center gap-3 rounded-card border border-rule bg-tint p-3 text-sm text-ink"><span aria-hidden className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-ink motion-reduce:animate-none" />{busy}</p>}

      {s.step === "business" && (
        <section>
          <Title>Tell us about your business</Title>
          <div className="mt-5 flex gap-2">
            <Pill selected={s.mode === "link"} onClick={() => patch({ mode: "link" })}>Website link</Pill>
            <Pill selected={s.mode === "text"} onClick={() => patch({ mode: "text" })}>2 lines</Pill>
          </div>
          {s.mode === "link" ? (
            <Input label="Website link" value={s.url} onChange={(url) => patch({ url })} placeholder="yourbusiness.com" />
          ) : (
            <Input label="Describe your business in 2 lines" value={s.text} onChange={(text) => patch({ text })} placeholder="We run a cafe in Indore. Cold coffee and fresh croissants." rows={3} />
          )}
          <DeskButton className="mt-6 w-full" size="lg" onClick={readBusiness} disabled={!!busy || (s.mode === "link" ? s.url.trim().length < 3 : s.text.trim().length < 8)}>Continue</DeskButton>
        </section>
      )}

      {s.step === "confirm" && (
        <section>
          <Title>Did we get this right?</Title>
          <p className="mt-2 text-sm text-muted">We left blank anything we couldn’t find. Add or fix what you like.</p>
          <Input label="Business name" value={s.facts.name} onChange={(v) => setFact("name", v)} maxLength={60} />
          <Input label="What you sell" value={s.facts.product} onChange={(v) => setFact("product", v)} maxLength={120} />
          <Input label="Who it’s for (optional)" value={s.facts.customer} onChange={(v) => setFact("customer", v)} maxLength={120} />
          <Input label="Location (optional)" value={s.facts.location} onChange={(v) => setFact("location", v)} maxLength={60} />
          <DeskButton className="mt-6 w-full" size="lg" onClick={confirmFacts} disabled={!!busy || !s.facts.name.trim() || s.facts.product.trim().length < 2}>Looks right</DeskButton>
        </section>
      )}

      {s.step === "goal" && (
        <section>
          <Title>What should this ad do?</Title>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {GOALS.map(([id, label, hint]) => (
              <button
                key={id}
                onClick={() => {
                  track("onboarding_step", { step: "goal", goal: id });
                  post("/api/brand/update", { goal: id }).catch(() => undefined);
                  patch({ goal: id, step: "offer" });
                }}
                className={`rounded-card border bg-white p-4 text-left ${s.goal === id ? "border-strategy" : "border-rule hover:border-ink/30"}`}
              >
                <span className="block font-medium text-ink">{label}</span>
                <span className="block text-sm text-muted">{hint}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {s.step === "offer" && (
        <section>
          <Title>Anything to announce?</Title>
          <p className="mt-2 text-sm text-muted">Printed on the ad exactly as you type it.</p>
          <OfferFields value={s.offer} onChange={(offer) => patch({ offer })} />
          <DeskButton className="mt-6 w-full" size="lg" onClick={() => go("plan")}>Continue</DeskButton>
          <button onClick={() => { patch({ offer: {} }); go("plan"); }} className="tap mt-4 w-full justify-center text-sm text-muted underline underline-offset-4 hover:text-ink">Skip</button>
        </section>
      )}

      {s.step === "plan" && plan && (
        <section>
          <Title>Your plan</Title>
          <dl className="mt-6 divide-y divide-rule overflow-hidden rounded-card border border-rule bg-white">
            {([["Audience", plan.audience], ["Message", plan.message], ["Channel", plan.channel]] as const).map(([k, v]) => (
              <div key={k} className="p-4"><dt><Label>{k}</Label></dt><dd className="mt-1 text-ink">{v}</dd></div>
            ))}
          </dl>
          <button onClick={() => setDetails(!details)} aria-expanded={details} className="tap mt-3 text-sm text-ink underline decoration-accent decoration-2 underline-offset-4">{details ? "Hide details" : "See details"}</button>
          {details && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">{plan.details.map((d) => <li key={d}>{d}</li>)}</ul>}
          <DeskButton className="mt-6 w-full" size="lg" onClick={startAd} disabled={!!busy}>Create my ad</DeskButton>
        </section>
      )}

      {s.step === "ad" && (
        <section>
          <Title>Your first ad</Title>
          {!s.ad ? (
            !busy && <DeskButton className="mt-6 w-full" size="lg" onClick={() => (s.requestId ? void makeAd(s.requestId) : startAd())}>Try again</DeskButton>
          ) : (
            <>
              {s.ad.mock && <p className="mt-3 text-sm text-muted">Test mode: the picture is a placeholder.</p>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.ad.url} alt={`Ad: ${s.ad.headline}`} className="mt-4 w-full rounded-card border border-rule" />
              {s.ad.warnings.length > 0 && <ul className="mt-2 text-xs text-ink">{s.ad.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              <div className="mt-4 rounded-card border border-rule bg-white p-4">
                <Label>Caption</Label>
                <p className="mt-1 whitespace-pre-line text-sm text-ink">{s.ad.caption}</p>
                <button onClick={() => navigator.clipboard.writeText(s.ad!.caption).catch(() => undefined)} className="tap mt-2 text-sm text-ink underline decoration-accent decoration-2 underline-offset-4">Copy caption</button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <DeskButton onClick={download} disabled={!!busy}>Download</DeskButton>
                <DeskButton variant="secondary" onClick={startAd} disabled={!!busy}>Try another style</DeskButton>
                <DeskButton variant="secondary" onClick={() => { setDraft({ ...s.offer, cta: s.ad!.cta }); setEditing(!editing); }} disabled={!!busy}>Edit text</DeskButton>
                {!s.ad.cta && <DeskButton variant="secondary" onClick={() => { setDraft({ ...s.offer, cta: "" }); setEditing(true); }} disabled={!!busy}>+ Add button</DeskButton>}
              </div>
              {editing && (
                <div className="mt-4 rounded-card border border-rule bg-white p-4">
                  <p className="text-sm text-muted">Changes the offer and button for free. For a new headline, try another style.</p>
                  <OfferFields value={draft} onChange={(o) => setDraft({ ...o, cta: draft.cta })} />
                  <Input label="Button" value={draft.cta ?? ""} onChange={(cta) => setDraft({ ...draft, cta })} maxLength={24} />
                  <DeskButton variant="secondary" className="mt-4 w-full" onClick={applyEdit} disabled={!!busy}>Update ad</DeskButton>
                </div>
              )}
              <div className="mt-6">
                <Label>Would you post this?</Label>
                {feedback === "sent" ? (
                  <p className="mt-2 text-sm text-muted">Thanks — noted.</p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Pill selected={feedback === "yes"} onClick={() => sendFeedback("yes")}>Yes</Pill>
                    <Pill selected={feedback === "no"} onClick={() => setFeedback("no")}>No</Pill>
                    {feedback === "no" && REASONS.map((r) => <Pill key={r} onClick={() => sendFeedback("no", r)}>{r}</Pill>)}
                  </div>
                )}
              </div>
              <DeskButton variant="ghost" className="mt-6 w-full" onClick={finish} disabled={!!busy}>What next? Go to my dashboard →</DeskButton>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return <h1 className="font-display text-3xl leading-tight text-ink sm:text-4xl">{children}</h1>;
}

function Input({ label, value, onChange, placeholder, rows, maxLength }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; maxLength?: number;
}) {
  const cls = "mt-2 w-full px-4 py-3 text-base";
  return (
    <label className="mt-4 block">
      <span className="text-sm font-medium text-ink">{label}</span>
      {rows ? (
        <textarea rows={rows} value={value} placeholder={placeholder} maxLength={600} onChange={(e) => onChange(e.target.value)} className={cls} />
      ) : (
        <input aria-label={placeholder} value={value} placeholder={placeholder} maxLength={maxLength ?? 300} onChange={(e) => onChange(e.target.value)} className={cls} />
      )}
    </label>
  );
}

function OfferFields({ value, onChange }: { value: Offer; onChange: (o: Offer) => void }) {
  const set = (k: keyof Offer, v: string) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-x-3 sm:grid-cols-2">
      <Input label="Price" value={value.price ?? ""} onChange={(v) => set("price", v)} placeholder="₹199" maxLength={20} />
      <Input label="Old price" value={value.oldPrice ?? ""} onChange={(v) => set("oldPrice", v)} placeholder="₹280" maxLength={20} />
      <Input label="Discount" value={value.discount ?? ""} onChange={(v) => set("discount", v)} placeholder="20% off" maxLength={30} />
      <Input label="Date" value={value.date ?? ""} onChange={(v) => set("date", v)} placeholder="Till Sunday" maxLength={40} />
    </div>
  );
}
