import { getOrCreateUser } from "@/lib/users";
import { listAds } from "@/lib/ads";
import HomeDesk from "@/components/dashboard/HomeDesk";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: { c?: string };
}) {
  const user = await getOrCreateUser();
  const ads = await listAds(user.id, 8);

  // Validate `c` looks like a uuid before passing through; ignore otherwise.
  const chatId =
    searchParams?.c && /^[0-9a-f-]{36}$/i.test(searchParams.c)
      ? searchParams.c
      : null;

  return <HomeDesk ads={ads} initialChatId={chatId} />;
}
