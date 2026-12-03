import { getOrCreateUser } from "@/lib/users";
import { DeleteAccount } from "./DeleteAccount";

export default async function AccountPage() {
  const user = await getOrCreateUser();
  return (
    <div className="mx-auto w-full max-w-xl overflow-y-auto px-5 py-10">
      <h1 className="font-display text-3xl text-ink">Your account</h1>
      <p className="mt-2 text-muted">{String(user.email)}</p>
      <DeleteAccount needsPassword={!!user.password_hash} />
    </div>
  );
}
