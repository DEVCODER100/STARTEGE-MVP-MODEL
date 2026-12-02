import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import { SessionProvider } from "next-auth/react";
import { MotionPreference } from "@/components/MotionPreference";
import { PostHogProvider } from "@/components/PostHogProvider";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Stratège — Your personal strategy desk",
  description:
    "Stratège turns everyday business moments into clear marketing decisions and finished creative work.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${instrumentSans.variable} font-sans antialiased`}>
        <SessionProvider>
          <MotionPreference>
            <PostHogProvider>{children}</PostHogProvider>
          </MotionPreference>
        </SessionProvider>
      </body>
    </html>
  );
}
