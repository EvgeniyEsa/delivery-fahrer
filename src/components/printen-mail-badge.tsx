"use client"

import { useEffect, useState } from "react"

import { printenMailUnread } from "@/app/printen/mail-actions"
import { nextMenuBadge, printenMailBadgeText } from "@/lib/mail-icon-badge"
import { MAIL_REFRESH_MS } from "@/lib/mailbox"

export function PrintenMailBadge() {
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    let stopped = false
    async function refresh() {
      try {
        const unread = await printenMailUnread()
        if (!stopped) setCount((previous) => nextMenuBadge(previous, [unread]))
      } catch {
        // A failed poll keeps the last number on the mail tab.
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), MAIL_REFRESH_MS)
    const onFocus = () => void refresh()
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onFocus)
    return () => {
      stopped = true
      window.clearInterval(timer)
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onFocus)
    }
  }, [])

  const text = printenMailBadgeText(count)
  if (!text) return null
  return (
    <span
      aria-label={`${count} непрочитанных`}
      className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs text-white"
    >
      {text}
    </span>
  )
}
