import type { Config } from "tailwindcss";

// Every colour points at a token in app/globals.css.
const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const bg = token("bg");
const fg = token("fg");
const muted = token("fg-muted");
const line = token("line");
const tint = token("tint");
const sans = ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"];

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: fg,
        "on-accent": token("on-accent"),
        muted,
        rule: line,
        "line-strong": token("line-strong"),
        tint,
        accent: {
          DEFAULT: token("accent"),
          hover: token("accent-hover"),
          light: token("accent-hover"),
          tint: token("accent-tint"),
        },

        // Old names, mapped to the tokens until each screen is restyled.
        paper: bg,
        canvas: tint,
        strategy: { DEFAULT: fg, deep: fg, tint },
        "bg-primary": bg,
        "bg-sidebar": tint,
        "bg-surface": bg,
        "bg-soft": tint,
        "bg-accent-dk": tint,
        border: line,
        "border-strong": token("line-strong"),
        "text-primary": fg,
        "text-secondary": muted,
        "text-muted": muted,
      },
      borderColor: { DEFAULT: line },
      fontFamily: { sans, display: sans, mono: sans },
      fontSize: {
        label: ["0.8125rem", { lineHeight: "1.25rem" }],
      },
      borderRadius: {
        DEFAULT: "var(--radius-control)",
        md: "var(--radius-control)",
        lg: "var(--radius-control)",
        card: "var(--radius-panel)",
        artifact: "var(--radius-panel)",
        pill: "9999px",
      },
      boxShadow: {
        card: "none",
        artifact: "none",
        raised: "none",
        elevated: "0 8px 24px -12px rgb(var(--shadow) / 0.18)",
        focus: "0 0 0 2px rgb(var(--fg))",
      },
      transitionTimingFunction: {
        desk: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      transitionDuration: {
        micro: "150ms",
        panel: "300ms",
      },
    },
  },
  plugins: [],
};
export default config;
