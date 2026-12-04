"use client";

import { THEME_KEY } from "@/lib/theme";

// Both labels are rendered and CSS shows the right one, so the server needn't know the theme.
export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* storage blocked: lasts until reload */ }
  };

  return (
    <button type="button" onClick={toggle} className="tap justify-center text-ink/80 underline underline-offset-4 hover:text-ink">
      <span className="theme-to-dark"><span className="sr-only">Switch to </span>Dark<span className="sr-only"> theme</span></span>
      <span className="theme-to-light"><span className="sr-only">Switch to </span>Light<span className="sr-only"> theme</span></span>
    </button>
  );
}
