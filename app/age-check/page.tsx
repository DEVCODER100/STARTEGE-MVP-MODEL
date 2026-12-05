import { redirect } from "next/navigation";
import { getOrCreateUser } from "@/lib/users";
import { restriction } from "@/lib/access";
import { NOINDEX } from "@/lib/site";
import { AgeCheck } from "./AgeCheck";

export const metadata = NOINDEX;
export const dynamic = "force-dynamic";

export default async function AgeCheckPage() {
  const user = await getOrCreateUser({ allowRestricted: true }).catch(() => redirect("/login?expired=1"));
  const blocked = restriction(user);
  if (!blocked) redirect("/dashboard");
  return <AgeCheck suspended={blocked === "suspended"} needsPassword={!!user.password_hash} />;
}
