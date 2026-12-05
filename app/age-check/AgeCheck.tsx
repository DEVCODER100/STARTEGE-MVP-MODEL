"use client";

import { useEffect } from "react";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { BirthDateForm } from "@/components/auth/BirthDateForm";
import { DeleteAccount } from "@/app/(dashboard)/account/DeleteAccount";
import { saveConsent } from "@/lib/consent";
import { CONTACT_EMAIL } from "@/lib/site";

export function AgeCheck({ suspended, needsPassword }: { suspended: boolean; needsPassword: boolean }) {
  const router = useRouter();
  // No analytics on a suspended account.
  useEffect(() => {
    if (suspended) saveConsent("denied");
  }, [suspended]);

  return (
    <main id="main" className="flex min-h-screen items-center justify-center bg-paper px-5 py-10">
      <div className="w-full max-w-sm">
        <h1 className="font-display text-3xl leading-tight text-ink">{suspended ? "Your account is suspended" : "One question first"}</h1>
        {suspended ? (
          <>
            <p className="mt-3 text-sm text-muted">
              You can’t use Stratège with this account. To ask for a review, email <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
            <DeleteAccount needsPassword={needsPassword} />
          </>
        ) : (
          <>
            <p className="mt-3 text-sm text-muted">Please enter your date of birth to continue.</p>
            <BirthDateForm
              endpoint="/api/account/age"
              onDone={() => {
                router.replace("/dashboard");
                router.refresh();
              }}
            />
          </>
        )}
        <button type="button" onClick={() => signOut({ callbackUrl: "/" })} className="tap mt-6 text-sm text-muted underline">
          Sign out
        </button>
      </div>
    </main>
  );
}
