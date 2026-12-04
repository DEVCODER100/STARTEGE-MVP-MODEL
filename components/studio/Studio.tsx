"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { STUDIO_BRIEF_KEY } from "@/lib/studio-brief";
import type { Layers } from "@/lib/text-overlay";
import AdCanvas, { Placeholder, type Version } from "./AdCanvas";

interface Meta {
  copy?: { headline?: string; subhead?: string; cta?: string | null };
  caption?: string;
  renderState?: { v: number; backgroundUrl: string; layers?: Layers; price?: string };
}
interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  image_url?: string | null;
  image_meta?: Meta | null;
  actions?: { field: string; options: { label: string; value: string }[] } | null;
}
type Payload = { text: string; briefAnswer?: { field: string; value: string } };

const QUICK = ["New background", "Add price", "Change style"];
const SIZES = ["1:1", "4:5", "9:16", "16:9"];
const pill = "min-h-11 rounded-pill border border-rule bg-white px-4 text-sm text-ink hover:border-ink disabled:opacity-50";
const primary = "min-h-11 rounded bg-accent px-5 text-sm font-semibold text-ink hover:bg-accent-hover disabled:opacity-50";

const toVersion = (m: Msg): Version => ({
  id: m.id,
  url: m.image_url!,
  background: m.image_meta?.renderState?.backgroundUrl,
  layers: m.image_meta?.renderState?.layers,
});

const captionOf = (m?: Msg) =>
  m?.image_meta?.caption ?? m?.content.split("copy this into your post:\n\n")[1] ?? "";

export default function Studio({ initialChatId }: { initialChatId: string | null }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; retry?: () => void } | null>(null);
  const [motion, setMotion] = useState<"reveal" | "change" | "none">("none");
  const [previous, setPrevious] = useState<Version>();
  const [panel, setPanel] = useState<"text" | "size" | null>(null);
  const [draft, setDraft] = useState({ headline: "", subhead: "", cta: "", price: "" });
  const [copied, setCopied] = useState(false);
  const chatId = useRef<string | null>(initialChatId);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const buttonInput = useRef<HTMLInputElement>(null);
  const started = useRef(false);
  const busy = step !== null;

  const imageMessages = messages.filter((m) => m.image_url);
  const current = imageMessages.find((m) => m.id === selected) ?? imageMessages[imageMessages.length - 1];
  const editable = current?.image_meta?.renderState?.v === 3;
  const last = messages[messages.length - 1];
  const options = !busy && last?.role === "assistant" ? last.actions : null;
  const confirm = !busy && last?.role === "assistant" && last.content.includes('Reply "yes"');

  const load = useCallback(async () => {
    const res = await fetch(`/api/chats/${chatId.current}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not load this ad.");
    setMessages(data.messages);
    return data.messages as Msg[];
  }, []);

  // Show a newly saved version with the right motion.
  const arrive = (list: Msg[], before?: Msg) => {
    const newest = list.filter((m) => m.image_url).pop();
    if (!newest || imageMessages.some((m) => m.id === newest.id)) return;
    setPrevious(before ? toVersion(before) : undefined);
    setMotion(before ? "change" : "reveal");
    setSelected(newest.id);
  };

  const send = async (payload: Payload) => {
    const before = current;
    const optimistic: Msg = { id: `local-${Date.now()}`, role: "user", content: payload.text };
    setMessages((m) => [...m, optimistic]);
    setError(null);
    setPanel(null);
    setStep("Reading your request");
    try {
      const history = [...messages, optimistic]
        .slice(-20)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) || "…" }));
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-progress": "1" },
        body: JSON.stringify({
          mode: "create",
          studio: true,
          chatId: chatId.current,
          baseMessageId: before?.id,
          briefAnswer: payload.briefAnswer,
          messages: history,
        }),
      });
      // Progress arrives as one JSON object per line; early refusals are plain JSON.
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let data: { reply?: string; error?: string; chatId?: string } = {};
      for (;;) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = done ? "" : lines.pop()!;
        for (const line of lines.filter(Boolean)) {
          const event = JSON.parse(line);
          if (event.step) setStep(event.step);
          else data = event.result ?? event;
        }
        if (done) break;
      }
      if (!res.ok || data.error || !data.reply) throw new Error(data.error || "Something went wrong.");
      if (data.chatId && data.chatId !== chatId.current) {
        chatId.current = data.chatId;
        window.history.replaceState(window.history.state, "", `/task?c=${data.chatId}`);
      }
      if (chatId.current) arrive(await load(), before);
      else setMessages((m) => [...m, { id: `reply-${Date.now()}`, role: "assistant", content: data.reply! }]);
      window.dispatchEvent(new CustomEvent("stratege:chats-changed"));
    } catch (e) {
      setError({
        message: e instanceof Error ? e.message : "Could not reach the server.",
        retry: () => send(payload),
      });
    } finally {
      setStep(null);
    }
  };

  const saveVersion = async (patch: Record<string, string>) => {
    if (!current || busy) return;
    const before = current;
    setError(null);
    setStep("Redrawing the text");
    try {
      const res = await fetch("/api/image/version", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: before.id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update the ad.");
      arrive(await load(), before);
      setPanel(null);
    } catch (e) {
      setError({ message: e instanceof Error ? e.message : "Could not update the ad.", retry: () => saveVersion(patch) });
    } finally {
      setStep(null);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initialChatId) {
      load().catch((e) => setError({ message: e.message }));
      return;
    }
    let brief: string | null = null;
    try {
      brief = sessionStorage.getItem(STUDIO_BRIEF_KEY);
      sessionStorage.removeItem(STUDIO_BRIEF_KEY);
    } catch {
      /* storage blocked: start empty */
    }
    if (brief) send({ text: brief });
    // Runs once on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, step]);

  const download = async () => {
    if (!current) return;
    try {
      const blob = await (await fetch(current.image_url!)).blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "stratege-ad.jpg";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      window.open(current.image_url!, "_blank", "noopener");
    }
  };

  const openText = () => {
    const copy = current?.image_meta?.copy;
    setDraft({
      headline: copy?.headline ?? "",
      subhead: copy?.subhead ?? "",
      cta: copy?.cta ?? "",
      price: current?.image_meta?.renderState?.price ?? "",
    });
    setPanel(panel === "text" ? null : "text");
  };

  const addButton = () => {
    if (panel !== "text") openText();
    window.setTimeout(() => buttonInput.current?.focus(), 0);
  };

  const title = messages.find((m) => m.role === "user")?.content ?? "New ad";
  const caption = captionOf(current);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto lg:grid lg:grid-cols-[340px_1fr_132px] lg:grid-rows-1 lg:overflow-hidden">
      <section aria-label="Chat" className="flex shrink-0 flex-col border-rule bg-white lg:min-h-0 lg:border-r">
        <div className="flex items-center justify-between gap-2 px-5 pt-5">
          <h1 className="truncate text-xl text-ink">{title}</h1>
          {/* A full load, so a chat started on this page is cleared. */}
          <button type="button" onClick={() => window.location.assign("/task")} className="tap shrink-0 text-sm text-muted hover:text-ink">
            New ad
          </button>
        </div>

        <div ref={log} role="log" aria-live="polite" className="max-h-[45vh] flex-1 space-y-3 overflow-auto px-5 py-4 lg:max-h-none">
          {!messages.length && !busy && (
            <p className="text-sm text-muted">
              Describe the ad you want. I will ask only for what is missing.{" "}
              <Link href="/task/options" className="underline underline-offset-4">
                Upload a product or screenshot instead
              </Link>
              .
            </p>
          )}
          {messages.map((m) => (
            <p
              key={m.id}
              className={`w-fit max-w-[90%] whitespace-pre-wrap rounded-card px-3.5 py-2.5 text-sm ${
                m.role === "user" ? "ml-auto bg-ink text-paper" : "bg-tint text-ink"
              }`}
            >
              {m.content.split("\n\nRecommended caption")[0]}
            </p>
          ))}
          {busy && <p className="w-fit animate-pulse rounded-card bg-tint px-3.5 py-2.5 text-sm text-muted">{step}…</p>}
          {error && (
            <div role="alert" className="rounded-card border border-ink px-3.5 py-2.5 text-sm text-ink">
              <p>{error.message}</p>
              {error.retry && (
                <button type="button" onClick={error.retry} className="tap mt-1 font-semibold underline underline-offset-4">
                  Try again
                </button>
              )}
            </div>
          )}
        </div>

        <div className="px-5 pb-5">
          {options?.options.length ? (
            <div key={last.id} className="q-slide mb-3 flex flex-wrap gap-2">
              {options.options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={pill}
                  onClick={() => send({ text: o.label, briefAnswer: { field: options.field, value: o.value } })}
                >
                  {o.label}
                </button>
              ))}
            </div>
          ) : confirm ? (
            <div className="q-slide mb-3 flex gap-2">
              <button type="button" className={primary} onClick={() => send({ text: "yes" })}>
                Yes, make it
              </button>
            </div>
          ) : current ? (
            <div className="mb-3 flex flex-wrap gap-2">
              {QUICK.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
                  className={pill}
                  onClick={() => {
                    if (q !== "Add price") return void send({ text: q });
                    setText("Add price ₹");
                    input.current?.focus();
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          ) : null}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const value = text.trim();
              if (!value || busy) return;
              setText("");
              send({ text: value });
            }}
          >
            <input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              aria-label={current ? "Ask for a change" : "Describe your ad"}
              placeholder={current ? "Ask for a change" : "Describe your ad"}
              className="min-h-11 min-w-0 flex-1 px-3 text-sm"
            />
            <button type="submit" disabled={busy || !text.trim()} className={primary}>
              Send
            </button>
          </form>
        </div>
      </section>

      <section aria-label="Your ad" className="flex shrink-0 flex-col items-center gap-4 bg-tint p-5 lg:min-h-0 lg:overflow-auto">
        {current ? (
          <>
            <AdCanvas
              key={current.id}
              version={toVersion(current)}
              previous={previous}
              motion={motion}
              alt={current.image_meta?.copy?.headline || "Your ad"}
              onDone={() => setMotion("none")}
            />
            {busy && (
              <p role="status" className="text-sm text-muted">
                {step}…
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-2.5">
              <button type="button" className={pill} onClick={openText} disabled={!editable || busy} aria-expanded={panel === "text"}>
                Edit text
              </button>
              {!current.image_meta?.copy?.cta && (
                <button type="button" className={pill} onClick={addButton} disabled={!editable || busy}>
                  + Add button
                </button>
              )}
              <button type="button" className={pill} onClick={() => setPanel(panel === "size" ? null : "size")} disabled={!editable || busy} aria-expanded={panel === "size"}>
                Resize
              </button>
              <button type="button" className={primary} onClick={download}>
                Download
              </button>
            </div>
            {panel === "size" && (
              <div className="q-slide flex flex-wrap justify-center gap-2">
                {SIZES.map((s) => (
                  <button key={s} type="button" className={pill} onClick={() => saveVersion({ aspectRatio: s })}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {panel === "text" && (
              <form
                className="q-slide w-full max-w-[420px] space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveVersion(draft);
                }}
              >
                {(
                  [
                    ["headline", "Headline", 60],
                    ["subhead", "Subheading", 90],
                    ["price", "Price", 20],
                    ["cta", "Button", 24],
                  ] as const
                ).map(([key, label, max]) => (
                  <label key={key} className="block text-[13px] text-muted">
                    {label}
                    <input
                      ref={key === "cta" ? buttonInput : undefined}
                      value={draft[key]}
                      maxLength={max}
                      required={key === "headline"}
                      onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                      className="mt-1 block min-h-11 w-full px-3 text-sm text-ink"
                    />
                  </label>
                ))}
                <button type="submit" disabled={busy} className={primary}>
                  Save as new version
                </button>
              </form>
            )}
            {caption && (
              <div className="w-full max-w-[420px] text-sm text-ink">
                <div className="flex items-center justify-between">
                  <p className="label">Caption</p>
                  <button
                    type="button"
                    className="tap text-sm underline underline-offset-4"
                    onClick={() =>
                      navigator.clipboard.writeText(caption).then(
                        () => {
                          setCopied(true);
                          window.setTimeout(() => setCopied(false), 1500);
                        },
                        () => undefined
                      )
                    }
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="whitespace-pre-wrap">{caption}</p>
              </div>
            )}
          </>
        ) : busy ? (
          <Placeholder step={step!} />
        ) : (
          <p className="py-10 text-sm text-muted">Your ad will appear here.</p>
        )}
      </section>

      <section aria-label="Versions" className="shrink-0 border-rule bg-white p-4 lg:min-h-0 lg:overflow-auto lg:border-l">
        <h2 className="text-sm text-ink">Versions</h2>
        <ol className="mt-3 flex gap-3 overflow-x-auto lg:flex-col">
          {imageMessages
            .map((m, i) => ({ m, n: i + 1 }))
            .reverse()
            .map(({ m, n }) => (
              <li key={m.id} className="w-24 shrink-0 lg:w-auto">
                <button
                  type="button"
                  aria-label={`Version ${n}`}
                  aria-current={m.id === current?.id ? "true" : undefined}
                  onClick={() => {
                    setMotion("none");
                    setPanel(null);
                    setSelected(m.id);
                  }}
                  className={`block w-full rounded border-2 p-1 ${m.id === current?.id ? "border-ink" : "border-rule"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.image_url!} alt="" className="w-full rounded" />
                </button>
              </li>
            ))}
        </ol>
      </section>
    </div>
  );
}
