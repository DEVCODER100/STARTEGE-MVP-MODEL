"use client";

import { useSession } from "next-auth/react";
import { DeskButton } from "@/components/ui/primitives";

/** The one call to action on public pages. */
export function CreateAdButton({ className }: { className?: string }) {
  const { status } = useSession();
  return (
    <DeskButton href={status === "authenticated" ? "/onboarding" : "/signup"} className={className}>
      Create my ad
    </DeskButton>
  );
}
