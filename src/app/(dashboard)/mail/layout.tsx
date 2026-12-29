import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Почта",
  applicationName: "Почта",
  description: "Ящики broetli.com",
  manifest: "/mail.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Почта",
    statusBarStyle: "default",
  },
}

export default function MailLayout({ children }: { children: React.ReactNode }) {
  return children
}
