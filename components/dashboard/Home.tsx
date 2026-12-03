"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { SavedAd } from "@/lib/ads";
import { nearestFestival } from "@/lib/festivals";
import { useRouter } from "next/navigation";
import { STUDIO_BRIEF_KEY } from "@/lib/studio-brief";

const LINK_RX = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i;

export default function Home({
  ads,
  onStart,
}: {
  ads: SavedAd[];
  onStart: (prompt: string) => void; // opens the chat
}) {
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const openStudio = (brief: string) => {
    try {
      sessionStorage.setItem(STUDIO_BRIEF_KEY, brief);
    } catch {
      /* storage blocked: the Studio opens empty */
    }
    router.push("/task");
  };

  const prefill = (value: string) => {
    setText(value);
    setError(null);
    input.current?.focus();
  };

  const festival = () => {
    const next = nearestFestival(30);
    prefill(next ? `A ${next.name} greeting for my customers` : "A festival greeting for ");
  };

  const quickStarts: [string, () => void][] = [
    ["New offer", () => prefill("A new offer: ")],
    ["Product post", () => prefill("A product post about ")],
    ["Festival greeting", festival],
    ["Plan my week", () => onStart("Plan my week of posts")],
  ];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (reading) return;
    if (!value) {
      input.current?.focus();
      return;
    }
    if (!LINK_RX.test(value)) {
      openStudio(value);
      return;
    }
    // A website link: read it first, so the ad is about what the site sells.
    setReading(true);
    setError(null);
    try {
      const res = await fetch("/api/brand/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: value }),
      });
      const body = await res.json();
      const about = [body.data?.brand_name, body.data?.product || body.data?.description]
        .filter(Boolean)
        .join(": ")
        .slice(0, 600);
      if (!res.ok || !about || ["blocked", "empty", "error"].includes(body.outcome)) {
        setError(body.error || "That website could not be read. Describe your ad in a few words instead.");
        return;
      }
      openStudio(about);
    } catch {
      setError("Could not reach the website reader. Try again, or describe your ad instead.");
    } finally {
      setReading(false);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-paper">
      <div className="max-w-[1080px] px-5 py-10 sm:px-12 sm:py-14">
        <h1 className="font-display text-3xl leading-tight text-ink sm:text-[40px]">
          What do you want to promote today?
        </h1>

        <form onSubmit={submit} className="mt-5 max-w-[760px]">
          <div className="flex flex-col gap-2 rounded-2xl border-2 border-ink bg-white p-2.5 outline-offset-2 focus-within:outline focus-within:outline-2 focus-within:outline-ink sm:flex-row sm:items-center">
            <input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              aria-label="Describe your ad, or paste your website link"
              placeholder="Describe your ad, or paste your website link"
              className="min-h-11 min-w-0 flex-1 !border-0 px-2.5 text-base focus-visible:!outline-none"
            />
            <button
              type="submit"
              disabled={reading}
              className="min-h-11 shrink-0 rounded bg-accent px-5 text-[15px] font-semibold text-ink hover:bg-accent-hover disabled:opacity-60"
            >
              {reading ? "Reading your website…" : "Create ad"}
            </button>
          </div>
        </form>
        {error && <p role="alert" className="mt-2 text-sm text-ink">{error}</p>}

        <div className="mt-4 flex flex-wrap gap-2.5">
          {quickStarts.map(([label, run]) => (
            <button
              key={label}
              type="button"
              onClick={run}
              disabled={reading}
              className="min-h-11 rounded-pill border border-rule bg-white px-4 text-[15px] text-ink hover:border-ink"
            >
              {label}
            </button>
          ))}
        </div>

        <section aria-labelledby="your-ads" className="mt-12">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="your-ads" className="text-xl text-ink">Your ads</h2>
            {ads.length > 0 && (
              <Link href="/library" className="tap text-sm text-muted underline underline-offset-4 hover:text-ink">
                See all
              </Link>
            )}
          </div>

          {ads.length === 0 ? (
            <p className="mt-3 max-w-md text-muted">
              No ads yet.{" "}
              <button type="button" onClick={() => input.current?.focus()} className="text-ink underline underline-offset-4">
                Make your first one
              </button>
              : say what you want to promote and it will appear here.
            </p>
          ) : (
            <ul className="mt-4 grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
              {ads.map((ad, i) => (
                <li key={`${ad.url}-${i}`}>
                  <a href={ad.url} target="_blank" rel="noopener noreferrer" className="block rounded">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ad.url}
                      alt={ad.headline || "Your ad"}
                      loading="lazy"
                      className="aspect-[4/5] w-full rounded bg-tint object-contain"
                    />
                    {ad.headline && <span className="mt-2 block truncate text-[13px] text-muted">{ad.headline}</span>}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
