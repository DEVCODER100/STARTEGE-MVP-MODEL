"use client";

import { useState } from "react";
import Turnstile from "@/components/auth/Turnstile";
import { json, request } from "@/lib/client-fetch";

const field = "mt-1 w-full rounded border border-rule bg-white px-3 py-2 text-ink";

export function ContactForm() {
  const [form, setForm] = useState({ name: "", email: "", message: "", website: "" });
  const [captchaToken, setCaptchaToken] = useState("");
  const [round, setRound] = useState(0);
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("busy");
    setError(null);
    try {
      await request("/api/contact", json("POST", { ...form, captchaToken }), 20_000);
      setState("sent");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
      setRound((n) => n + 1);
    }
  };

  if (state === "sent") return <p role="status" className="mt-6">Thanks. Your message has been sent.</p>;

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <label className="block text-sm">Name<input required maxLength={120} autoComplete="name" className={field} value={form.name} onChange={set("name")} /></label>
      <label className="block text-sm">Email<input required type="email" maxLength={200} autoComplete="email" className={field} value={form.email} onChange={set("email")} /></label>
      <label className="block text-sm">Message<textarea required minLength={10} maxLength={4000} rows={6} className={field} value={form.message} onChange={set("message")} /></label>
      <input aria-hidden="true" tabIndex={-1} autoComplete="off" name="website" className="hidden" value={form.website} onChange={set("website")} />
      <p className="text-sm text-muted">We use these details only to reply to you. See the <a className="underline" href="/privacy">privacy policy</a>.</p>
      <Turnstile key={round} onToken={setCaptchaToken} />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={state === "busy"} className="h-11 rounded bg-ink px-6 font-medium text-white disabled:opacity-50">
        {state === "busy" ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
