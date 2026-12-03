"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";
import { NAV } from "./nav";

interface ChatSummary {
  id: string;
  title: string;
  mode: string;
}

export function Wordmark() {
  return (
    <span className="font-display text-xl text-ink">
      Stratège<span className="text-accent" aria-hidden="true">.</span>
    </span>
  );
}

// Everything inside the sidebar. Shared by the desktop rail and the mobile drawer.
export default function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const activeChatId = useSearchParams().get("c");
  const { data: session } = useSession();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [imagesLeft, setImagesLeft] = useState<number | null>(null);

  const load = useCallback(() => {
    fetch("/api/chats")
      .then((r) => r.json())
      .then((d) => Array.isArray(d.chats) && setChats(d.chats))
      .catch(() => undefined);
    fetch("/api/usage")
      .then((r) => r.json())
      .then((d) => {
        const left = d.usage?.images?.remaining;
        if (typeof left === "number") setImagesLeft(left);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    window.addEventListener("stratege:chats-changed", load);
    window.addEventListener("stratege:usage-changed", load);
    return () => {
      window.removeEventListener("stratege:chats-changed", load);
      window.removeEventListener("stratege:usage-changed", load);
    };
  }, [load, pathname]);

  const name = session?.user?.name || session?.user?.email?.split("@")[0] || "Founder";

  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4">
      <nav aria-label="Main" className="space-y-1">
        {NAV.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            onClick={() => {
              // Home always opens a fresh conversation.
              if (href === "/dashboard") window.dispatchEvent(new CustomEvent("stratege:new-chat"));
              onNavigate?.();
            }}
            className={`flex min-h-11 items-center rounded px-3.5 text-[15px] ${
              pathname === href ? "bg-ink font-semibold text-paper" : "text-ink hover:bg-tint"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="mt-8 min-h-0 flex-1 overflow-auto">
        {chats.length > 0 && (
          <>
            <p className="label px-3.5">Recent</p>
            <ul className="mt-1">
              {chats.map((chat) => (
                <li key={chat.id}>
                  <button
                    onClick={() => {
                      router.push(`${chat.mode === "create" ? "/task" : "/dashboard"}?c=${chat.id}`);
                      onNavigate?.();
                    }}
                    aria-current={activeChatId === chat.id ? "true" : undefined}
                    className={`block min-h-9 w-full truncate rounded px-3.5 text-left text-sm text-ink ${
                      activeChatId === chat.id ? "bg-tint font-medium" : "hover:bg-tint"
                    }`}
                  >
                    {chat.title}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Link href="/upgrade" onClick={onNavigate} className="mt-3 block rounded-card border border-rule px-3.5 py-3 hover:border-line-strong">
        <span className="block text-sm font-semibold text-ink">
          {imagesLeft === null ? "Image credits" : `${imagesLeft} image${imagesLeft === 1 ? "" : "s"} left`}
        </span>
        {/* One plan exists during the private beta; paid plans are not open. */}
        <span className="block text-[13px] text-muted">Today · Free beta</span>
      </Link>

      <div className="mt-3 px-3.5 text-[13px] text-muted">
        <span className="block truncate">{name}</span>
        <div className="mt-1 flex gap-4">
          <Link href="/account" onClick={onNavigate} className="tap hover:text-ink">Account</Link>
          <button onClick={() => signOut({ callbackUrl: "/" })} className="tap hover:text-ink">Sign out</button>
        </div>
      </div>
    </div>
  );
}
