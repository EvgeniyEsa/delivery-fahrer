import type { Metadata, Viewport } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { DriverKeep } from "@/components/driver-keep"
import { DriverShell } from "@/components/driver-shell"
import { DriverPrefsProvider } from "@/components/driver-prefs"
import { readDriverPrefs } from "@/lib/driver-prefs-server"

export const metadata: Metadata = {
  title: "Fahrer",
  applicationName: "Водитель",
  description: "Доставки на сегодня",
  manifest: "/driver/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Водитель",
    statusBarStyle: "black",
  },
  icons: {
    icon: [
      { url: "/driver/mark-192.png", sizes: "192x192", type: "image/png" },
      { url: "/driver/mark-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/driver/mark-180.png", sizes: "180x180", type: "image/png" }],
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#3c3f46",
}

export default function DriverLayout({ children }: LayoutProps<"/driver">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 bg-background px-4 py-5">
          <DriverShell />
        </main>
      }
    >
      <DriverFrame>{children}</DriverFrame>
    </Suspense>
  )
}

async function DriverFrame({ children }: { children: React.ReactNode }) {
  await connection()
  const prefs = await readDriverPrefs()
  return (
    <DriverPrefsProvider initial={prefs}>
      <DriverKeep />
      {children}
    </DriverPrefsProvider>
  )
}
