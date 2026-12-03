import { pageMeta } from "@/lib/site";
import SignupForm from "@/components/auth/SignupForm";

export const metadata = pageMeta("/signup", "Create your free account | Stratège", "Sign up free and make your first ad from your business link. No credit card.");

export default function SignupPage() {
  return <SignupForm />;
}
