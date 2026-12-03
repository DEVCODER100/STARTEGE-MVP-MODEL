import { pageMeta } from "@/lib/site";
import { Suspense } from "react";
import LoginForm from "@/components/auth/LoginForm";

export const metadata = pageMeta("/login", "Log in | Stratège", "Log in to your Stratège strategy desk.", false);

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-paper text-muted"><h1 className="sr-only">Log in</h1>Loading…</div>}>
      <LoginForm />
    </Suspense>
  );
}
