import type { Metadata } from "next"

export const metadata: Metadata = {
  title: {
    template: "%s · Printen",
    default: "Anmeldung",
  },
  description: "Zugang für Printen",
  manifest: "/printen.webmanifest",
  icons: {
    icon: [{ url: "/brand/brotli-mark.png", type: "image/png" }],
    apple: "/brand/brotli-mark.png",
  },
}

export default function PrintenLayout({ children }: { children: React.ReactNode }) {
  return children
}
