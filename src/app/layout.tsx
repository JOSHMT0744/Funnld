import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Instrument_Sans } from "next/font/google";
import "./globals.css";
import { GRID_VARS } from "./grid";

const sans = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: "600", variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: { default: "Funnld", template: "%s · Funnld" },
  description: "A private sales funnel.",
  robots: { index: false, follow: false },
};

// Draw to the screen's edges on phones; --safe-* (globals.css) keeps the
// content clear of notches and home bars.
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" style={GRID_VARS as CSSProperties} className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
