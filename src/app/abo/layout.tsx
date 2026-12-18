import type { Metadata, Viewport } from "next"

import { DocumentLanguage } from "@/components/document-language"

export const metadata: Metadata = {
  title: {
    template: "%s · Brötli",
    default: "Mein Abo",
  },
  description: "Brötchen im Abo bestellen.",
  openGraph: {
    siteName: "Brötli",
    description: "Brötchen im Abo bestellen.",
    locale: "de_DE",
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function AboLayout({ children }: LayoutProps<"/abo">) {
  return (
    <>
      <DocumentLanguage lang="de" />
      {children}
    </>
  )
}
