"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";
import { json, request } from "@/lib/client-fetch";

const field = "mt-1 w-full rounded border border-rule bg-white px-3 py-2 text-ink";

export function DeleteAccount({ needsPassword }: { needsPassword: boolean }) {
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request("/api/account", json("DELETE", { confirm, password: needsPassword ? password : undefined }));
      await signOut({ callbackUrl: "/" });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-8 space-y-4 rounded-card border border-rule p-5">
      <h2 className="font-display text-xl text-ink">Delete account and data</h2>
      <p className="text-sm text-muted">
        This permanently removes your account, brand details, chats, campaigns and saved images. It cannot be undone.
      </p>
      {needsPassword && (
        <label className="block text-sm">Password<input type="password" required autoComplete="current-password" className={field} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      )}
      <label className="block text-sm">Type DELETE to confirm<input required className={field} value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy || confirm !== "DELETE"} className="h-11 rounded border border-red-700 px-5 font-medium text-red-700 disabled:opacity-50">
        {busy ? "Deleting…" : "Delete my account"}
      </button>
    </form>
  );
}
