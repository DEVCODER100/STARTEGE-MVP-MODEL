import { NOINDEX } from "@/lib/site";
import { pageUser } from "@/lib/users";

export const metadata = NOINDEX;

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  await pageUser();
  return children;
}
