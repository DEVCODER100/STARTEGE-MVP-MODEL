"use client";

import { useEffect, useState } from "react";
import type { SavedAd } from "@/lib/ads";
import DashboardChat from "./DashboardChat";
import Home from "./Home";

// /dashboard is the home screen until a conversation is opened or started.
export default function HomeDesk({ ads, initialChatId }: { ads: SavedAd[]; initialChatId: string | null }) {
  const [starter, setStarter] = useState<string | null>(null);

  useEffect(() => {
    if (initialChatId) setStarter(null);
  }, [initialChatId]);

  useEffect(() => {
    const home = () => setStarter(null);
    window.addEventListener("stratege:new-chat", home);
    return () => window.removeEventListener("stratege:new-chat", home);
  }, []);

  if (!initialChatId && !starter) {
    return <Home ads={ads} onStart={setStarter} />;
  }
  return <DashboardChat initialChatId={initialChatId} starter={initialChatId ? null : starter} />;
}
