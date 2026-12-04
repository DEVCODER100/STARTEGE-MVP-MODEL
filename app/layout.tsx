import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import { MotionPreference } from "@/components/MotionPreference";
import { PostHogProvider } from "@/components/PostHogProvider";
import { CookieBanner } from "@/components/legal/CookieBanner";
import { SITE_URL } from "@/lib/site";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Stratège: turn your business link into ad images",
  description:
    "Stratège turns your business link into a marketing plan, an ad image and a caption.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className={`${instrumentSans.variable} font-sans antialiased`}>
        <a href="#main" className="skip-link">Skip to content</a>
        <SessionProvider>
          <MotionPreference>
            <PostHogProvider>{children}</PostHogProvider>
          </MotionPreference>
        </SessionProvider>
        <CookieBanner />
      </body>
    </html>
  );
}
