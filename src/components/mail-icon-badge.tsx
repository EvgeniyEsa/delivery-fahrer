"use client"

import { useEffect } from "react"

import { applyMailIconBadge, type BadgeHost, type BadgePermission } from "@/lib/mail-icon-badge"

const TAG = "broetli-unread"
const WORKER = "/mail-sw.js"

let pageNote: Notification | null = null

function permissionOf(): BadgePermission {
  if (typeof Notification === "undefined") return "unsupported"
  const value = Notification.permission
  if (value === "granted" || value === "denied" || value === "default") return value
  return "unsupported"
}

function showOnPage(title: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return
  pageNote?.close()
  pageNote = new Notification(title, { tag: TAG })
}

function closeOnPage() {
  pageNote?.close()
  pageNote = null
}

function activated(registration: ServiceWorkerRegistration): Promise<ServiceWorker> {
  if (registration.active) return Promise.resolve(registration.active)
  const pending = registration.installing || registration.waiting
  if (!pending) return Promise.reject(new Error("no worker"))
  return new Promise((resolve, reject) => {
    pending.addEventListener("statechange", () => {
      if (pending.state === "activated") resolve(pending)
      if (pending.state === "redundant") reject(new Error("redundant"))
    })
  })
}

async function notify(scope: string, count: number, title: string) {
  if (!("serviceWorker" in navigator)) {
    if (count > 0) showOnPage(title)
    else closeOnPage()
    return
  }
  try {
    const registration = await navigator.serviceWorker.register(WORKER, { scope })
    const worker = await activated(registration)
    worker.postMessage({ type: "mail-badge", count, title })
  } catch {
    if (count > 0) showOnPage(title)
    else closeOnPage()
  }
}

function browserHost(scope: string): BadgeHost {
  const badge = navigator as Navigator & {
    setAppBadge?: (count: number) => Promise<void>
    clearAppBadge?: () => Promise<void>
  }
  return {
    permission: permissionOf(),
    requestPermission: async () => {
      if (typeof Notification === "undefined") return "unsupported"
      try {
        const value = await Notification.requestPermission()
        if (value === "granted" || value === "denied" || value === "default") return value
      } catch {
        return "denied"
      }
      return "denied"
    },
    setAppBadge: async (count) => {
      if (!badge.setAppBadge) return
      await badge.setAppBadge(count)
    },
    clearAppBadge: async () => {
      if (!badge.clearAppBadge) return
      await badge.clearAppBadge()
    },
    showNotification: (title) => notify(scope, 1, title),
    closeNotification: () => notify(scope, 0, ""),
  }
}

export function MailIconBadge({
  counts,
  scope,
}: {
  counts: Array<number | null>
  scope: string
}) {
  const key = counts.map((count) => (count == null ? "" : String(count))).join(",")
  useEffect(() => {
    void applyMailIconBadge(counts, browserHost(scope))
  }, [counts, key, scope])
  return null
}
