"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import SidebarContent, { Wordmark } from "./SidebarContent";

// Top bar + slide-in drawer for screens under `lg`, where the desktop Sidebar is
// hidden. Without this, mobile/tablet users have no nav, profile, or sign-out.
export default function MobileNav() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);

  // Close the drawer whenever the route changes.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Lock body scroll while the drawer is open.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // Close on Escape for keyboard users.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const name = session?.user?.name || session?.user?.email?.split("@")[0] || "Founder";
  const initial = name.slice(0, 1).toUpperCase();

  return (
    <>
      {/* Top bar (mobile + tablet only) */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-rule bg-paper px-3 lg:hidden">
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-ink/[0.04]"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 6h18M3 12h18M3 18h18" strokeLinecap="round" />
          </svg>
        </button>
        <Link href="/" className="tap flex items-center">
          <Wordmark />
        </Link>
        <button
          onClick={() => setOpen(true)}
          aria-label="Profile and menu"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-rule bg-white font-medium text-ink"
        >
          {initial}
        </button>
      </header>

      {/* Drawer */}
      {open && (
        <div className="fixed inset-0 z-[95] lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-hidden />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-[84%] max-w-xs flex-col bg-paper shadow-elevated"
          >
            <div className="flex h-14 items-center justify-between border-b border-rule px-4">
              <Wordmark />
              <button
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-ink/[0.04]"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col pt-4">
              <SidebarContent onNavigate={() => setOpen(false)} />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
