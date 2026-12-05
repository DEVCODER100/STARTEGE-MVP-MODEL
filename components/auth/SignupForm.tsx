"use client";

import { send } from "@/lib/client-fetch";
import { useId, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Turnstile from "./Turnstile";
import { BirthDateForm } from "./BirthDateForm";
import { saveConsent } from "@/lib/consent";
import { AGE_REFUSED } from "@/lib/age-message";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { LogoMark } from "@/components/ui/Logo";
import { DeskButton, Label } from "@/components/ui/primitives";
import { gallery } from "@/lib/brand";

function BrandLogo() {
  return (
    <Link href="/" className="tap inline-flex items-center gap-2.5" aria-label="Stratège home">
      <LogoMark size={28} />
      <span className="font-display text-[1.35rem] leading-none tracking-tight">Stratège</span>
    </Link>
  );
}

function Field({
  label,
  type = "text",
  placeholder,
  value,
  onChange,
  autoComplete,
}: {
  label: string;
  type?: string;
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
}) {
  const id = useId();
  const isPassword = type === "password";
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">{label}</label>
      <div className="relative">
      <input
        id={id}
        type={isPassword && shown ? "text" : type}
        spellCheck={isPassword ? false : undefined}
        autoCapitalize={isPassword ? "off" : undefined}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required
        className={`h-12 w-full px-4 text-base ${isPassword ? "pr-20" : ""}`}
      />
      {isPassword && (
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-controls={id}
          aria-label={shown ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 min-w-16 rounded px-3 text-sm font-medium text-ink underline underline-offset-4"
        >
          {shown ? "Hide" : "Show"}
        </button>
      )}
      </div>
    </div>
  );
}

// Rotating illustrative examples for a made-up business. Not customer stories.
function RotatingProof() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const g = gallery[i];
  return (
    <div className="relative hidden flex-col justify-between overflow-hidden border-r border-rule bg-tint p-10 text-ink lg:flex">
      <div className="relative">
        <BrandLogo />
      </div>
      <div className="relative">
        <Label>Example for a made-up business</Label>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={i}
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -10 }}
            transition={{ duration: 0.4 }}
            className="mt-3"
          >
            <p className="font-display text-2xl leading-snug text-ink">{g.input}</p>
            <p className="mt-4 text-sm text-muted">{g.choice}</p>
            <div className="mt-4 rounded-card border border-rule bg-white p-4">
              <p className="text-sm text-ink">{g.output}</p>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="relative flex">
        {gallery.map((_, j) => (
          <button
            key={j}
            type="button"
            onClick={() => setI(j)}
            aria-label={`Show example ${j + 1}`}
            aria-pressed={j === i}
            className="flex h-8 min-w-6 items-center justify-center px-1"
          >
            <span className={`h-1 rounded-full transition-all ${j === i ? "w-6 bg-ink" : "w-2 bg-ink/20"}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

export default function SignupForm({ initialStep }: { initialStep: "age" | "form" | "blocked" }) {
  const [step, setStep] = useState(initialStep);
  const router = useRouter();
  const hasGoogle = !!process.env.NEXT_PUBLIC_GOOGLE_ENABLED;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaRound, setCaptchaRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Please enter your name.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await send("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, name: name.trim(), captchaToken, agreed }),
      });
      const data = await res.json();
      setCaptchaRound((n) => n + 1); // tokens are single-use
      if (data.ageRequired) {
        setStep("age");
        return;
      }
      if (!res.ok) {
        setError(data.error || "Could not create your account.");
        return;
      }
      const r = await signIn("credentials", { email: email.trim(), password, redirect: false });
      if (!r || r.error) {
        setError("Account created. Please sign in.");
        router.push("/login");
        return;
      }
      router.push("/onboarding");
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <RotatingProof />
      <div id="main" className="flex items-center justify-center bg-paper px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="lg:hidden">
            <BrandLogo />
          </div>
          <Label>Free to start</Label>
          <h1 className="mt-1 font-display text-3xl leading-tight text-ink">
            Create your first ad
          </h1>
          <p className="mt-2 text-sm text-muted">
            Tell us about your business and get one ad you would actually post.
          </p>
          {step === "blocked" && <p role="alert" className="mt-6 text-sm text-ink">{AGE_REFUSED}</p>}
          {step === "age" && (
            <BirthDateForm
              endpoint="/api/auth/age"
              onDone={() => setStep("form")}
              onBlocked={() => {
                setStep("blocked");
                saveConsent("denied"); // no analytics for a refused visitor
              }}
            />
          )}
          {step === "form" && (
            <>
          <form className="mt-6 space-y-4" onSubmit={submit}>
            <Field label="Your name" placeholder="Aarohi Mehta" value={name} onChange={setName} autoComplete="name" />
            <Field label="Work email" type="email" placeholder="you@brand.in" value={email} onChange={setEmail} autoComplete="email" />
            <Field label="Password" type="password" placeholder="At least 8 characters" value={password} onChange={setPassword} autoComplete="new-password" />
            <label className="flex items-start gap-2.5 text-sm text-ink">
              <input type="checkbox" required className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>
                I agree to the <Link href="/terms" className="underline">terms</Link> and to my data being used as the{" "}
                <Link href="/privacy" className="underline">privacy policy</Link> describes.
              </span>
            </label>
            <Turnstile key={captchaRound} onToken={setCaptchaToken} />
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <DeskButton type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? "Creating your account…" : "Create your first ad"}
            </DeskButton>
          </form>

          {hasGoogle && (
            <button
              type="button"
              onClick={() => signIn("google", { callbackUrl: "/onboarding" })}
              className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded border border-rule bg-white text-sm font-medium text-ink hover:border-ink/40 hover:bg-tint"
            >
              <svg width="16" height="16" viewBox="0 0 18 18"><path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.7H9v3.3h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z"/><path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.3c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.9 10.6a5.4 5.4 0 0 1 0-3.4V4.9H.9a9 9 0 0 0 0 8.1l3-2.4z"/><path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3l2.6-2.6A9 9 0 0 0 .9 4.9l3 2.3C4.6 5.1 6.6 3.6 9 3.6z"/></svg>
              Continue with Google
            </button>
          )}

          {hasGoogle && (
            <p className="mt-2 text-xs text-muted">
              Continuing with Google means you accept the <Link href="/terms" className="underline">terms</Link> and{" "}
              <Link href="/privacy" className="underline">privacy policy</Link>.
            </p>
          )}

            </>
          )}

          <p className="mt-6 text-center text-sm text-muted">
            Already have an account?{" "}
            <Link href="/login" className="tap font-medium text-ink underline decoration-accent decoration-2 underline-offset-4">
              Log in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
