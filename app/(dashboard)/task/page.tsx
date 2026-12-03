import Studio from "@/components/studio/Studio";

export default function ImageStudioPage({ searchParams }: { searchParams: { c?: string } }) {
  const chatId = searchParams.c && /^[0-9a-f-]{36}$/i.test(searchParams.c) ? searchParams.c : null;
  return <Studio key={chatId ?? "new"} initialChatId={chatId} />;
}
