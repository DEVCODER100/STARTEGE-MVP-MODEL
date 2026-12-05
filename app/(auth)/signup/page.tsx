import { pageMeta } from "@/lib/site";
import { cookies } from "next/headers";
import { AGE_BLOCK_COOKIE, mayCreateAccount } from "@/lib/age";
import SignupForm from "@/components/auth/SignupForm";

export const metadata = pageMeta("/signup", "Create your free account | Stratège", "Sign up free and make your first ad from your business link. No credit card.");

export default async function SignupPage() {
  const jar = cookies();
  const step = jar.get(AGE_BLOCK_COOKIE) ? "blocked" : (await mayCreateAccount(jar)) ? "form" : "age";
  return <SignupForm initialStep={step} />;
}
