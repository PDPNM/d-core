import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Anek_Latin, JetBrains_Mono } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "katex/dist/katex.min.css";
import "./globals.css";

// One family for Latin and Hindi. The width axis gives headings their wide cut.
const anek = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--font-sans", adjustFontFallback: false });
const anekHindi = Anek_Devanagari({ subsets: ["devanagari"], variable: "--font-hindi", preload: false, adjustFontFallback: false });
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: `${BRAND.name} — ${BRAND.subtitle}`,
  description: BRAND.tagline,
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: BRAND.name,
  },
};

export const viewport: Viewport = {
  themeColor: "#050811",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${anek.variable} ${anekHindi.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="font-sans antialiased selection:bg-[#2b66ff]/40">
        {children}
      </body>
    </html>
  );
}
