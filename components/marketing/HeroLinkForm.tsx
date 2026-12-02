"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { DeskButton } from "@/components/ui/primitives";
import { PENDING_LINK_KEY } from "@/lib/pending-link";

// Holds the link in this browser tab so onboarding can pre-fill it after sign-up.
export function HeroLinkForm() {
  const router = useRouter();
  const { status } = useSession();
  const [url, setUrl] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (url.trim()) sessionStorage.setItem(PENDING_LINK_KEY, url.trim());
    } catch { /* storage blocked: onboarding asks for the link again */ }
    router.push(status === "authenticated" ? "/onboarding" : "/signup");
  };

  return (
    <form onSubmit={submit} className="mt-8 flex max-w-xl flex-col gap-3 sm:flex-row">
      <input
        type="text"
        inputMode="url"
        autoComplete="url"
        required
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-label="Your website link"
        placeholder="yourbusiness.com"
        className="h-12 w-full min-w-0 px-4 text-base sm:flex-1"
      />
      <DeskButton type="submit" size="lg" className="shrink-0">
        Create my ad
      </DeskButton>
    </form>
  );
}
