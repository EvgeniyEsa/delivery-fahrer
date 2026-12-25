import type { Metadata, Viewport } from "next"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { connection } from "next/server"
import { Suspense } from "react"

import { DriverKeep } from "@/components/driver-keep"
import { DriverSplash } from "@/components/driver-splash"
import { DriverPrefsProvider } from "@/components/driver-prefs"
import { readDriverPrefs } from "@/lib/driver-prefs-server"

const driverFaviconBoot = readFileSync(join(process.cwd(), "public/driver-favicon-boot.js"), "utf8")

export const metadata: Metadata = {
  title: "Fahrer",
  applicationName: "Водитель",
  description: "Доставки на сегодня",
  manifest: "/driver/manifest.json?v=45",
  appleWebApp: {
    capable: true,
    title: "Водитель",
    statusBarStyle: "black",
  },
  icons: {
    icon: [
      { url: "/driver/mark-192.png?v=45", sizes: "192x192", type: "image/png" },
      { url: "/driver/mark-512.png?v=45", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/driver/mark-180.png?v=45", sizes: "180x180", type: "image/png" }],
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
    <>
      <script dangerouslySetInnerHTML={{ __html: driverFaviconBoot }} />
      <DriverSplash />
      <Suspense fallback={null}>
        <DriverFrame>{children}</DriverFrame>
      </Suspense>
    </>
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
