"use client";

import { useState } from "react";
import { send } from "@/lib/client-fetch";
import { DeskButton } from "@/components/ui/primitives";

/** Neutral date-of-birth question: nothing pre-filled and no mention of any age limit. */
export function BirthDateForm({ endpoint, onDone, onBlocked }: { endpoint: string; onDone: () => void; onBlocked?: () => void }) {
  const [dob, setDob] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Every answer is confirmed, whatever the date, so the step gives nothing away.
    if (!confirming) return setConfirming(true);
    setBusy(true);
    setError(null);
    try {
      const res = await send(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dob }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return onDone();
      if (data.blocked && onBlocked) return onBlocked();
      setError(data.error || "Something went wrong. Please try again.");
    } catch (err) {
      setError((err as Error).message);
    }
    setConfirming(false);
    setBusy(false);
  };

  return (
    <form className="mt-6 space-y-4" onSubmit={submit}>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-ink">Date of birth</span>
        <input type="date" required autoComplete="off"
          value={dob}
          onChange={(e) => {
            setDob(e.target.value);
            setConfirming(false);
          }} className="h-12 w-full px-4 text-base" />
      </label>
      {confirming && (
        <p role="status" className="text-sm text-ink">
          You entered {new Date(`${dob}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}. Is that right?
        </p>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <DeskButton type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? "Checking…" : confirming ? "Yes, that’s right" : "Continue"}
      </DeskButton>
    </form>
  );
}
