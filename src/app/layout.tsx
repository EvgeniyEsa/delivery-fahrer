import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";

import { ReleaseSiteWorker } from "@/components/release-site-worker";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin", "cyrillic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "cyrillic"],
});

export const metadata: Metadata = {
  title: {
    default: "Delivery Manager",
    template: "%s · Delivery Manager",
  },
  description: "Панель управления доставками",
  icons: {
    icon: [{ url: "/brand/brotli-mark.png", type: "image/png" }],
    apple: "/brand/brotli-mark.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ru"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Script src="/driver-favicon-boot.js" strategy="beforeInteractive" />
        <ReleaseSiteWorker />
        {children}
      </body>
    </html>
  );
}
