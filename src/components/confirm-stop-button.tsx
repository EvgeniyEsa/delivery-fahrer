"use client"

import { useEffect, useRef, useState } from "react"

import { saveStopDelivered } from "@/app/driver/actions"
import { revealStop } from "@/components/stable-details"
import { DRIVER_SCROLL } from "@/lib/driver-scroll"
import { buttonVariants } from "@/components/ui/button"
import { formatDriverTime } from "@/lib/delivery-date"
import { useDriverPhrase } from "@/components/driver-prefs"
import { forgetDelivery, readDeliveries, rememberDelivery } from "@/lib/tour-device"
import { cn } from "cn"

export function ConfirmStopButton({
  stopId,
  shopify,
  day,
  label,
  arrived = false,
}: {
  stopId: string
  shopify: boolean
  day: string
  label: string
  arrived?: boolean
}) {
  const [localAt, setLocalAt] = useState<string | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const { t, locale } = useDriverPhrase()

  useEffect(() => {
    setLocalAt(readDeliveries(day)[stopId]?.at ?? null)
  }, [day, stopId])

  useEffect(() => {
    const node = button.current
    const details = node?.closest("details")
    if (!node || !(details instanceof HTMLDetailsElement) || !details.open) return
    node.scrollIntoView(DRIVER_SCROLL)
  }, [])

  if (localAt) {
    return <p className="text-sm">{t("savedPhone", { time: formatDriverTime(localAt, locale) })}</p>
  }

  return (
    <button
      ref={button}
      type="button"
      data-confirm=""
      className={cn(
        buttonVariants({ size: "lg" }),
        "h-12 w-full text-base",
        arrived && "bg-green-600 text-white hover:bg-green-700",
      )}
      onClick={(event) => {
        const at = new Date().toISOString()
        rememberDelivery(day, stopId, { at, shopify })
        setLocalAt(at)
        const details = event.currentTarget.closest("details")
        if (details instanceof HTMLDetailsElement) {
          paintLocalDelivery(details, at)
          if (!unfinishedCustomer(details)) window.dispatchEvent(new Event("driver-go-home"))
          openAfterDelivery(details)
        }
        window.dispatchEvent(new Event("tour-queue"))
        void saveStopDelivered(stopId, shopify, day, at)
          .then((result) => {
            if (result.ok) forgetDelivery(day, stopId)
          })
          .catch(() => {})
          .finally(() => window.dispatchEvent(new Event("tour-queue")))
      }}
    >
      {label}
    </button>
  )
}

export function openAfterDelivery(details: HTMLDetailsElement) {
  details.open = false
  let sibling = details.closest("li")?.nextElementSibling ?? null
  while (sibling) {
    const card = sibling.querySelector("details")
    if (card instanceof HTMLDetailsElement && !stopFinished(card)) {
      revealStop(card)
      return
    }
    sibling = sibling.nextElementSibling
  }
}

function unfinishedCustomer(details: HTMLDetailsElement) {
  const list = details.closest("ul")
  if (!list) return false
  for (const card of list.querySelectorAll("details[data-stop-id]")) {
    if (!(card instanceof HTMLDetailsElement) || card === details) continue
    const id = card.dataset.stopId ?? ""
    if (!id || id.startsWith("pick:") || id.startsWith("self:") || card.hasAttribute("data-pickup")) continue
    if (!stopFinished(card)) return true
  }
  return false
}

function stopFinished(card: HTMLDetailsElement) {
  return card.dataset.localDelivered === "true" || card.classList.contains("opacity-60")
}

export function paintLocalDelivery(details: HTMLDetailsElement, at: string) {
  details.classList.add("opacity-60")
  details.dataset.localDelivered = "true"
  const summary = details.querySelector("summary")
  if (!summary || summary.querySelector("[data-local-time]")) return
  const stamp = document.createElement("span")
  stamp.dataset.localTime = "true"
  stamp.className = "max-w-40 shrink-0 text-right text-xs text-muted-foreground"
  const locale = details.closest("[data-driver-locale]")?.getAttribute("data-driver-locale") || "de-DE"
  stamp.textContent = formatDriverTime(at, locale)
  const chevron = summary.querySelector("svg")
  if (chevron) summary.insertBefore(stamp, chevron)
  else summary.append(stamp)
}
