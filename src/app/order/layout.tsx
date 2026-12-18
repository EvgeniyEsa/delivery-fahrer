import type { Metadata, Viewport } from "next"

export const metadata: Metadata = {
  title: {
    template: "%s · Brötli",
    default: "Bestellung",
  },
  description: "Brötchenbestellung",
  manifest: "/order.webmanifest",
  openGraph: {
    siteName: "Brötli",
    description: "Brötchenbestellung",
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function OrderLayout({ children }: LayoutProps<"/order">) {
  return children
}
