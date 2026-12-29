"use client"

import { useSyncExternalStore } from "react"

import { mailAppKeepsMailboxes } from "@/lib/mail-close"

function subscribe() {
  return () => {}
}

function mailWindowStaysOnMailboxes() {
  const manifest = document.querySelector('link[rel="manifest"]')?.getAttribute("href") ?? ""
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  return mailAppKeepsMailboxes(standalone, manifest)
}

export function MailClose({
  href,
  label,
  className,
  children,
}: {
  href: string
  label: string
  className: string
  children: React.ReactNode
}) {
  const hide = useSyncExternalStore(subscribe, mailWindowStaysOnMailboxes, () => false)
  if (hide) return null
  return (
    <a href={href} data-mail-close="" aria-label={label} className={className}>
      {children}
    </a>
  )
}
