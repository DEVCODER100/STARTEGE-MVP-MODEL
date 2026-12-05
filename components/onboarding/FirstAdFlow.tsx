"use client";

import { send } from "@/lib/client-fetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DeskButton, Label, Pill } from "@/components/ui/primitives";
import { Loading } from "@/components/onboarding/Loading";
import { PENDING_LINK_KEY } from "@/lib/pending-link";
import {
  ctaForGoal, dateLabel, descriptionProblem, formatOffer, inferGoal, linkProblem, nameProblem, productProblem, restoreStep,
  type Step,
} from "@/lib/first-ad-input";
import type { Offer } from "@/lib/ad-brief-v3";

// Business → check what we found → first ad.
// Progress lives in localStorage (per user), so a refresh resumes the same step and
// never makes a second ad: the request id is saved BEFORE generating.

interface Facts { name: string; product: string; customer: string; location: string }
interface Ad {
  url: string;
  state: { styleId: string } & Record<string, unknown>;
  headline: string;
  subhead?: string;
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
  offer: Offer;
  requestId: string | null;
  ad: Ad | null;
  usedStyles: string[];
  startedAt: number;
}

const NO_FACTS: Facts = { name: "", product: "", customer: "", location: "" };
const EMPTY: Saved = {
  step: "business", mode: "link", url: "", text: "", facts: NO_FACTS,
  website: null, colors: [], offer: {}, requestId: null, ad: null, usedStyles: [], startedAt: 0,
};
const ORDER: Step[] = ["business", "confirm", "ad"];
const REASONS = ["layout", "text", "image", "off-brand"];
const TIMED_OUT = "That took too long. Your answers are saved — try again.";

const post = (url: string, body: unknown, timeoutMs?: number) =>
  send(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, timeoutMs);
const track = (type: string, metadata?: Record<string, string | number | boolean>) => {
  post("/api/events", { type, metadata }).catch(() => undefined);
};

type Event = { type: string; error?: string; useText?: boolean } & Record<string, unknown>;

/** Read a line-by-line response; returns the final "done" line or throws the server's message. */
async function stream(res: Response, onEvent: (e: Event) => void): Promise<Event> {
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || (res.status === 504 ? TIMED_OUT : "Something went wrong. Try again."));
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const chunk = await reader.read().catch(() => null);
    if (!chunk) break;
    buffer += decoder.decode(chunk.value, { stream: !chunk.done });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line) as Event;
      if (event.type === "done") return event;
      onEvent(event);
      if (event.type === "error") throw new Error(event.error);
    }
    if (chunk.done) break;
  }
  throw new Error(TIMED_OUT);
}

type Busy = "reading" | "saving" | "making" | "updating" | "downloading" | "leaving" | null;

export default function FirstAdFlow() {
  const router = useRouter();
  const [s, setS] = useState<Saved>(EMPTY);
  const [storageKey, setStorageKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<{ message: string; retry?: () => void } | null>(null);
  const [preview, setPreview] = useState<{ headline?: string; subhead?: string; cta?: string }>({});
  const [panel, setPanel] = useState<"offer" | "button" | null>(null);
  const [draft, setDraft] = useState<Offer>({});
  const [button, setButton] = useState("");
  const [feedback, setFeedback] = useState<"yes" | "no" | "sent" | null>(null);
  const working = useRef(false); // blocks double clicks
  const edited = useRef(new Set<keyof Facts>()); // fields the founder typed; reading never overwrites them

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
        if (saved) {
          const step = restoreStep(saved.step);
          setS({ ...EMPTY, ...saved, step, ...(link && step === "business" ? { url: link, mode: "link" as const } : {}) });
        } else {
          setS({ ...EMPTY, startedAt: Date.now(), url: link ?? data.profile?.website ?? "" });
          track("onboarding_started");
        }
        setStorageKey(key);
      } catch {
        setError({ message: "We couldn't load your account. Refresh the page." });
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

  const run = async (what: Busy, fn: () => Promise<void>, retry?: () => void) => {
    if (working.current) return false;
    working.current = true;
    setBusy(what);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError({ message: e instanceof Error ? e.message : "Something went wrong. Try again.", retry });
      return false;
    } finally {
      working.current = false;
      setBusy(null);
    }
  };

  // Keep what the founder typed; fill the rest from what we found.
  const merge = (found: Partial<Facts>, rest: Partial<Saved> = {}) =>
    setS((cur) => {
      const facts = { ...cur.facts };
      (Object.keys(found) as (keyof Facts)[]).forEach((k) => { if (!edited.current.has(k)) facts[k] = found[k] ?? ""; });
      return { ...cur, ...rest, facts };
    });

  const readBusiness = () => {
    const problem = s.mode === "link" ? linkProblem(s.url) : descriptionProblem(s.text);
    if (problem) return setError({ message: problem });
    const mode = s.mode;
    void run("reading", async () => {
      edited.current.clear();
      patch({ facts: NO_FACTS, website: null, colors: [], ad: null, offer: {}, requestId: null });
      try {
        const res = await post("/api/onboarding/read", mode === "link" ? { url: s.url } : { text: s.text });
        const done = await stream(res, (e) => {
          if (e.type === "site") merge({ name: String(e.name ?? "") }, { step: "confirm", website: String(e.website), colors: e.colors as string[] });
          if (e.type === "error" && e.useText) patch({ mode: "text" });
        });
        merge(done.facts as Facts, { step: "confirm", website: done.website as string | null, colors: (done.colors as string[]) ?? [] });
        track("onboarding_step", { step: "business", via: mode });
      } catch (e) {
        patch({ step: "business" });
        throw e;
      }
    }, readBusiness).then((read) => {
      // The site can't be read: retrying the same link won't help, so only offer the 2 lines.
      if (!read) setError((e) => (e?.message.includes("2 lines instead") ? { message: e.message } : e));
    });
  };

  const saveProfile = async (body: Record<string, unknown>) => {
    const res = await post("/api/brand/update", body);
    if (!res.ok) throw new Error("We couldn't save that. Try again.");
  };

  const makeAd = useCallback(
    (requestId: string) => {
      const attempt = () =>
        void run("making", async () => {
          setPreview({});
          const res = await post("/api/onboarding/ad", {
            requestId, facts: s.facts, about: s.mode === "text" ? s.text : "", offer: s.offer,
            colors: s.colors, avoidStyles: s.usedStyles.slice(0, 8),
          }, 90_000);
          const done = await stream(res, (e) => { if (e.type === "copy") setPreview(e as typeof preview); });
          const ad = done.ad as Ad & { goal?: string };
          if (!s.usedStyles.length) track("onboarding_step", { step: "first_ad", seconds: Math.round((Date.now() - s.startedAt) / 1000) });
          if (ad.goal) post("/api/brand/update", { goal: ad.goal }).catch(() => undefined);
          patch({ ad, requestId: null, usedStyles: [ad.state.styleId, ...s.usedStyles] });
          setFeedback(null);
          setPanel(null);
        }, attempt);
      attempt();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.facts, s.mode, s.text, s.offer, s.colors, s.usedStyles, s.startedAt]
  );

  const startAd = () => {
    const requestId = crypto.randomUUID();
    patch({ step: "ad", requestId });
    makeAd(requestId);
  };

  const confirmFacts = () => {
    const problem = nameProblem(s.facts.name) ?? productProblem(s.facts.product, s.facts.name);
    if (problem) return setError({ message: problem });
    void run("saving", async () => {
      const f = s.facts;
      await saveProfile({
        brand_name: f.name, product: f.product, target_audience: f.customer, city: f.location,
        ...(s.website ? { website: s.website } : {}),
        ...(s.colors.length ? { brand_colors: s.colors.join(", ") } : {}),
      });
      track("onboarding_step", { step: "confirm" });
    }, confirmFacts).then((saved) => { if (saved) startAd(); });
  };

  // Resume: a refresh while generating re-asks with the SAME request id.
  const resumed = useRef(false);
  useEffect(() => {
    if (!storageKey || resumed.current) return;
    resumed.current = true;
    if (s.step === "ad" && !s.ad && s.requestId) makeAd(s.requestId);
  }, [storageKey, s.step, s.ad, s.requestId, makeAd]);

  const download = () =>
    run("downloading", async () => {
      const blob = await (await send(s.ad!.url)).blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${(s.facts.name || "ad").replace(/[^\w-]+/g, "-").toLowerCase()}-ad.jpg`;
      a.click();
      URL.revokeObjectURL(a.href);
      track("image_downloaded", { styleId: s.ad!.state.styleId });
    });

  const applyEdit = (offer: Offer, cta: string) =>
    run("updating", async () => {
      const ad = s.ad!;
      const res = await post("/api/onboarding/edit", { state: ad.state, offer, cta, headline: ad.headline, subhead: ad.subhead ?? "" });
      const data = await res.json().catch(() => ({}));
      if (res.status === 400 || res.status === 422) return setError({ message: data.error }); // retrying the same text can't help
      if (!res.ok) throw new Error(data.error || "We couldn't update the text.");
      patch({ offer: data.offer, ad: { ...ad, url: data.url, cta, caption: data.caption } });
      setPanel(null);
    }, () => void applyEdit(offer, cta));

  const sendFeedback = (answer: "yes" | "no", reason?: string) => {
    track("ad_feedback", { answer, styleId: s.ad?.state.styleId ?? "", ...(reason ? { reason } : {}) });
    setFeedback(answer === "no" && !reason ? "no" : "sent");
  };

  const finish = () =>
    run("leaving", async () => {
      await saveProfile({ onboarding_complete: true });
      try { if (storageKey) localStorage.removeItem(storageKey); } catch { /* ignore */ }
      router.push("/dashboard");
      router.refresh();
    });

  if (!storageKey) return <p className="py-24 text-sm text-muted">{error?.message ?? "Loading…"}</p>;

  const index = ORDER.indexOf(s.step);
  const back = index > 0 && !busy ? () => { setError(null); patch({ step: ORDER[index - 1] }); } : null;
  const setFact = (k: keyof Facts, v: string) => {
    edited.current.add(k);
    setError(null);
    setS((cur) => ({ ...cur, facts: { ...cur.facts, [k]: v } }));
  };
  const checked = formatOffer(draft);
  const offerBad = Object.keys(checked.errors).length > 0;
  const ready = !nameProblem(s.facts.name) && !productProblem(s.facts.product, s.facts.name);

  return (
    <div className="w-full">
      <div className="mb-6 flex min-h-8 items-center justify-between">
        {back ? (
          <button onClick={back} className="tap -ml-2 px-2 py-1 text-sm text-muted hover:text-ink">← Back</button>
        ) : <span />}
        <span className="text-xs text-muted">Step {index + 1} of {ORDER.length}</span>
      </div>

      {error && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-red-600/30 p-3 text-sm text-red-700">
          <span>{error.message}</span>
          {error.retry && <DeskButton variant="secondary" size="sm" onClick={error.retry}>Retry</DeskButton>}
        </div>
      )}

      {s.step === "business" && (
        <section>
          <Title>Tell us about your business</Title>
          {busy === "reading" ? (
            <Loading title="Reading your business. This can take a minute." lines={s.mode === "link" ? ["Looking for what you sell", "Noticing your colours", "Taking it all in"] : ["Reading your two lines", "Taking it all in"]} />
          ) : (
            <>
              <div className="mt-5 flex gap-2">
                <Pill selected={s.mode === "link"} onClick={() => { setError(null); patch({ mode: "link" }); }}>Website link</Pill>
                <Pill selected={s.mode === "text"} onClick={() => { setError(null); patch({ mode: "text" }); }}>2 lines</Pill>
              </div>
              {s.mode === "link" ? (
                <Input label="Website link" value={s.url} onChange={(url) => { setError(null); patch({ url }); }} placeholder="yourbusiness.com" />
              ) : (
                <Input label="Describe your business in 2 lines" value={s.text} onChange={(text) => { setError(null); patch({ text }); }} placeholder="We run a cafe in Indore. Cold coffee and fresh croissants." rows={3} />
              )}
              <DeskButton className="mt-6 w-full" size="lg" onClick={readBusiness} disabled={!(s.mode === "link" ? s.url : s.text).trim()}>Continue</DeskButton>
            </>
          )}
        </section>
      )}

      {s.step === "confirm" && (
        <section>
          <Title>Did we get this right?</Title>
          {busy === "reading" ? (
            <Loading title="Still reading your site. This can take a minute." lines={["Looking for what you sell", "Reading between the headings"]} />
          ) : (
            <p className="mt-2 text-sm text-muted">Tap a card to change it. Only the name and what you sell are needed.</p>
          )}
          {s.colors.length > 0 && (
            <div className="ad-layer mt-4 flex items-center gap-2 rounded-card border border-rule bg-white p-4">
              <Label>Your colours</Label>
              {s.colors.map((c, i) => <span key={`${c}${i}`} title={c} className="h-6 w-6 rounded-full border border-rule" style={{ background: c }} />)}
            </div>
          )}
          <FactCard label="Business name" value={s.facts.name} onChange={(v) => setFact("name", v)} maxLength={60} required />
          {busy !== "reading" && (
            <>
              <FactCard label="What you sell" value={s.facts.product} onChange={(v) => setFact("product", v)} maxLength={120} required />
              <FactCard label="Who it’s for (optional)" value={s.facts.customer} onChange={(v) => setFact("customer", v)} maxLength={120} />
              <FactCard label="Location (optional)" value={s.facts.location} onChange={(v) => setFact("location", v)} maxLength={60} />
              <DeskButton className="mt-6 w-full" size="lg" onClick={confirmFacts} disabled={!!busy || !s.facts.name.trim() || !s.facts.product.trim()}>
                {busy === "saving" ? "Saving…" : "Make my ad"}
              </DeskButton>
            </>
          )}
        </section>
      )}

      {s.step === "ad" && (
        <section>
          <Title>Your first ad</Title>
          {busy === "making" ? (
            <>
              <Loading title="Making your ad. This can take a minute." lines={["Giving your product some room", "Choosing the light", "Letting the headline breathe", "Straightening the edges"]} />
              <Frame
                name={s.facts.name}
                product={s.facts.product}
                accent={s.colors[1]}
                headline={preview.headline}
                subhead={preview.subhead}
                cta={preview.cta ?? ctaForGoal(inferGoal(s.facts.product, s.text), s.facts.product, s.facts.name)}
              />
            </>
          ) : !s.ad ? (
            <DeskButton className="mt-6 w-full" size="lg" onClick={() => (s.requestId ? makeAd(s.requestId) : startAd())} disabled={!!busy || !ready}>Make my ad</DeskButton>
          ) : (
            <>
              {s.ad.mock && <p className="mt-3 text-sm text-muted">Test mode: the picture is a placeholder.</p>}
              <div className="relative mt-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.ad.url} alt={`Ad: ${s.ad.headline}`} className="block w-full rounded-card border border-rule" />
                {panel === "offer" && (checked.offer.price || checked.offer.discount || checked.offer.date) && (
                  <div aria-live="polite" className="absolute inset-x-0 bottom-0 flex h-1/5 flex-col items-center justify-center gap-1 rounded-b-card bg-black/85 px-3 text-center text-white">
                    <span className="text-[0.65rem] uppercase tracking-widest opacity-70">Preview</span>
                    <span className="flex flex-wrap items-center justify-center gap-2">
                      {checked.offer.price && <strong className="text-2xl">{checked.offer.price}</strong>}
                      {checked.offer.discount && <span className="rounded bg-white px-2 py-0.5 text-sm font-bold text-black">{checked.offer.discount}</span>}
                      {s.ad.cta && <span className="rounded-pill bg-accent px-3 py-1 text-sm font-bold text-on-accent">{s.ad.cta}</span>}
                    </span>
                    {checked.offer.date && <span className="text-sm">{checked.offer.date}</span>}
                  </div>
                )}
              </div>
              {s.ad.warnings.length > 0 && <ul className="mt-2 text-xs text-ink">{s.ad.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}

              <div className="mt-4 grid grid-cols-2 gap-3">
                <DeskButton variant="secondary" onClick={() => { setDraft(s.offer); setPanel(panel === "offer" ? null : "offer"); }} disabled={!!busy} aria-expanded={panel === "offer"}>
                  {s.offer.price || s.offer.discount || s.offer.date ? "Edit offer" : "Add an offer"}
                </DeskButton>
                <DeskButton variant="secondary" onClick={() => { setButton(s.ad!.cta); setPanel(panel === "button" ? null : "button"); }} disabled={!!busy} aria-expanded={panel === "button"}>Edit button</DeskButton>
              </div>

              {panel === "offer" && (
                <div className="mt-3 rounded-card border border-rule bg-white p-4">
                  <OfferEditor value={draft} onChange={setDraft} errors={checked.errors} />
                  <DeskButton variant="secondary" className="mt-4 w-full" onClick={() => void applyEdit(checked.offer, s.ad!.cta)} disabled={!!busy || offerBad}>
                    {busy === "updating" ? "Saving…" : "Apply to ad"}
                  </DeskButton>
                </div>
              )}
              {panel === "button" && (
                <div className="mt-3 rounded-card border border-rule bg-white p-4">
                  <Input label="Button text (leave empty for no button)" value={button} onChange={setButton} maxLength={24} />
                  <DeskButton variant="secondary" className="mt-4 w-full" onClick={() => void applyEdit(s.offer, button.trim())} disabled={!!busy}>
                    {busy === "updating" ? "Saving…" : "Apply to ad"}
                  </DeskButton>
                </div>
              )}

              <div className="mt-4 rounded-card border border-rule bg-white p-4">
                <Label>Caption</Label>
                <p className="mt-1 whitespace-pre-line text-sm text-ink">{s.ad.caption}</p>
                <button onClick={() => navigator.clipboard.writeText(s.ad!.caption).catch(() => undefined)} className="tap mt-2 text-sm text-ink underline decoration-accent decoration-2 underline-offset-4">Copy caption</button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <DeskButton onClick={download} disabled={!!busy}>Download</DeskButton>
                <DeskButton variant="secondary" onClick={startAd} disabled={!!busy}>Try another style</DeskButton>
              </div>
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

/** A finding the founder can tap to edit. Empty required ones start open. */
function FactCard({ label, value, onChange, maxLength, required }: {
  label: string; value: string; onChange: (v: string) => void; maxLength: number; required?: boolean;
}) {
  const [open, setOpen] = useState(() => !!required && !value);
  return (
    <div className="ad-layer mt-3">
      {open ? (
        <label className="block rounded-card border border-ink bg-white p-4">
          <span className="text-sm font-medium text-ink">{label}</span>
          <input autoFocus={!required} value={value} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} onBlur={() => { if (value.trim()) setOpen(false); }} className="mt-2 w-full px-3 py-2 text-base" />
        </label>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center justify-between gap-3 rounded-card border border-rule bg-white p-4 text-left hover:border-ink/30">
          <span className="min-w-0">
            <span className="block text-sm text-muted">{label}</span>
            <span className="block break-words text-ink">{value || "Not found — tap to add"}</span>
          </span>
          <span className="shrink-0 text-sm text-muted">Edit</span>
        </button>
      )}
    </div>
  );
}

/** The blank ad, filled only with data we really have. */
function Frame({ name, product, accent, headline, subhead, cta }: {
  name: string; product: string; accent?: string; headline?: string; subhead?: string; cta: string;
}) {
  return (
    <div className="mx-auto flex aspect-[4/5] w-full max-w-xs flex-col items-center rounded-card border border-rule bg-white p-4 text-center">
      <div className="min-h-16">
        {headline && <p className="ad-layer font-display text-xl text-ink">{headline}</p>}
        {subhead && <p className="ad-layer text-sm text-muted">{subhead}</p>}
      </div>
      <div className="my-3 flex w-full flex-1 items-center justify-center rounded border border-dashed border-line-strong p-3">
        <p className="ad-layer break-words text-sm text-muted">{product}</p>
      </div>
      <p className="ad-layer text-sm font-medium text-ink">{name}</p>
      <span className="ad-layer mt-2 rounded-pill border-2 px-4 py-1 text-sm font-medium text-ink" style={{ borderColor: accent ?? "rgb(var(--accent))" }}>{cta}</span>
    </div>
  );
}

function Input({ label, value, onChange, placeholder, rows, maxLength, type, min, error }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; maxLength?: number;
  type?: string; min?: string; error?: string;
}) {
  const cls = "mt-2 w-full px-4 py-3 text-base";
  return (
    <label className="mt-4 block">
      <span className="text-sm font-medium text-ink">{label}</span>
      {rows ? (
        <textarea rows={rows} value={value} placeholder={placeholder} maxLength={600} onChange={(e) => onChange(e.target.value)} className={cls} />
      ) : (
        <input type={type} min={min} inputMode={type ? undefined : "text"} value={value} placeholder={placeholder} maxLength={maxLength ?? 300} onChange={(e) => onChange(e.target.value)} className={cls} />
      )}
      {error && <span className="mt-1 block text-sm text-red-700">{error}</span>}
    </label>
  );
}

const TABS = ["Price", "Discount", "Date"] as const;
const WORDS = ["Till", "From", "On"] as const;

function OfferEditor({ value, onChange, errors }: { value: Offer; onChange: (o: Offer) => void; errors: Partial<Record<string, string>> }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Price");
  const [iso, setIso] = useState("");
  const [word, setWord] = useState<(typeof WORDS)[number]>("Till");
  const today = new Date().toLocaleDateString("en-CA");
  const setDate = (d: string, w: (typeof WORDS)[number]) => { setIso(d); setWord(w); onChange({ ...value, date: dateLabel(d, w) }); };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => <Pill key={t} selected={tab === t} onClick={() => setTab(t)}>{t}</Pill>)}
      </div>
      {tab === "Price" && <Input label="Price in ₹" value={value.price ?? ""} onChange={(price) => onChange({ ...value, price })} placeholder="199" maxLength={14} error={errors.price} />}
      {tab === "Discount" && <Input label="Discount in %" value={value.discount ?? ""} onChange={(discount) => onChange({ ...value, discount })} placeholder="30" maxLength={8} error={errors.discount} />}
      {tab === "Date" && (
        <>
          <div className="mt-4 flex gap-2">{WORDS.map((w) => <Pill key={w} selected={word === w} onClick={() => setDate(iso, w)}>{w}</Pill>)}</div>
          <Input label="Date" type="date" min={today} value={iso} onChange={(d) => setDate(d, word)} error={errors.date} />
          {value.date && <p className="mt-2 text-sm text-ink">Prints as “{value.date}”</p>}
        </>
      )}
    </>
  );
}
