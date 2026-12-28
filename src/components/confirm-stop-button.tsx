"use client"

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { createPortal } from "react-dom"

import { notifyDeliveredCustomer } from "@/app/driver/actions"
import { saveStopDelivered } from "@/lib/tour-delivery-send"
import { goButtonClass } from "@/components/map-go"
import { revealStop } from "@/components/stable-details"
import { buttonVariants } from "@/components/ui/button"
import { formatDriverTime } from "@/lib/delivery-date"
import { localTimeStampAction } from "@/lib/delivery-stamp"
import { useDriverPhrase } from "@/components/driver-prefs"
import { DELIVERY_REASON_CHOICES, isDeliveryReason } from "@/lib/delivery-reasons-parse"
import { confirmFillPercent, confirmFillStart, confirmOdometerText } from "@/lib/confirm-odometer"
import { confirmPressAction, confirmTooFarPlace, restoreConfirmTooFarMap } from "@/lib/confirm-too-far"
import { GO_HOLD_MS, goPressAction, manualDeliveryRow, reasonDialogConfirm } from "@/lib/go-hold"
import { openMaps } from "@/lib/tour-leg"
import { forgetDelivery, readDeliveries, rememberDelivery, rememberTourPlace } from "@/lib/tour-device"
import { cn } from "cn"

export function ConfirmStopButton({
  stopId,
  shopify,
  day,
  label,
  arrived = false,
  meters = null,
  arrival = "",
}: {
  stopId: string
  shopify: boolean
  day: string
  label: string
  arrived?: boolean
  meters?: number | null
  arrival?: string
}) {
  const [localAt, setLocalAt] = useState<string | null>(null)
  const [fillStart, setFillStart] = useState<number | null>(null)
  const [tooFarOpen, setTooFarOpen] = useState(false)
  const [tooFarShield, setTooFarShield] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const { t, locale } = useDriverPhrase()
  const odometer = confirmOdometerText(meters)
  const fill = confirmFillPercent(meters, fillStart)

  useEffect(() => {
    setLocalAt(readDeliveries(day)[stopId]?.at ?? null)
  }, [day, stopId])

  useEffect(() => {
    setFillStart((current) => confirmFillStart(current, meters))
  }, [meters])

  if (localAt) {
    return <p className="text-sm">{t("savedPhone", { time: formatDriverTime(localAt, locale) })}</p>
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        data-confirm=""
        className={cn(
          buttonVariants({ size: "lg" }),
          "relative h-12 w-full overflow-hidden bg-neutral-400 text-base text-white hover:bg-neutral-400",
          arrived && "hover:bg-green-700",
        )}
        onClick={(event) => {
          if (confirmPressAction({ meters, located: meters != null }) !== "confirm") {
            setTooFarOpen(true)
            return
          }
          const details = event.currentTarget.closest("details")
          const at = deliverStopFromCard({
            details: details instanceof HTMLDetailsElement ? details : null,
            day,
            stopId,
            shopify,
          })
          setLocalAt(at)
        }}
      >
        <span
          data-confirm-fill=""
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-green-600 transition-[width] duration-300"
          style={{ width: `${fill}%` }}
        />
        <span className="relative z-10">{label}</span>
        {odometer ? (
          <span data-stop-distance="" className="relative z-10 pl-2 tabular-nums">
            {odometer}
          </span>
        ) : (
          <span data-stop-distance="" className="sr-only">
            {t("stopDistanceUnknown")}
          </span>
        )}
        {arrival ? (
          <span data-confirm-arrival="" className="relative z-10 pl-2 tabular-nums">
            {arrival}
          </span>
        ) : null}
      </button>
      {tooFarOpen ? (
        <ConfirmTooFarDialog
          stopId={stopId}
          onClose={() => {
            setTooFarOpen(false)
            setTooFarShield(true)
            restoreConfirmTooFarMap(stopId)
            window.setTimeout(() => setTooFarShield(false), 400)
          }}
        />
      ) : null}
      {tooFarShield ? <ConfirmTooFarShield /> : null}
    </>
  )
}

function ConfirmTooFarShield() {
  if (typeof document === "undefined") return null
  return createPortal(
    <div data-confirm-too-far-shield="" className="fixed inset-0 z-[60]" />,
    document.body,
  )
}

function ConfirmTooFarDialog({ stopId, onClose }: { stopId: string; onClose: () => void }) {
  const { t } = useDriverPhrase()
  const [place, setPlace] = useState<ReturnType<typeof confirmTooFarPlace>>(null)

  useLayoutEffect(() => {
    const card = document.querySelector(`details[data-stop-id="${CSS.escape(stopId)}"]`)
    const node = card?.querySelector("[data-confirm]")
    const rect = node instanceof HTMLElement ? node.getBoundingClientRect() : null
    setPlace(
      confirmTooFarPlace(
        rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : null,
      ),
    )
  }, [stopId])

  if (typeof document === "undefined") return null
  return createPortal(
    <div
      className="fixed inset-0 z-[60] bg-black/50"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-confirm-too-far=""
        data-confirm-too-far-anchor=""
        aria-labelledby="confirm-too-far-title"
        className="fixed z-[61] rounded-2xl bg-card p-4 text-card-foreground shadow-lg"
        style={
          place
            ? {
                left: place.left,
                width: place.width,
                top: Math.max(8, place.top - 88),
              }
            : { left: 12, right: 12, bottom: 16 }
        }
      >
        <p id="confirm-too-far-title" className="text-lg font-semibold">
          {t("goTooFar")}
        </p>
        <button
          type="button"
          data-confirm-too-far-cancel=""
          className={cn(buttonVariants({ size: "lg" }), "mt-4 w-full text-base")}
          style={
            place
              ? {
                  position: "fixed",
                  top: place.top,
                  left: place.left,
                  width: place.width,
                  height: place.height,
                  marginTop: 0,
                }
              : { height: 48 }
          }
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onClose()
          }}
        >
          {t("cancel")}
        </button>
      </div>
    </div>,
    document.body,
  )
}

export function openAfterDelivery(details: HTMLDetailsElement) {
  details.open = false
  let sibling = details.closest("li")?.nextElementSibling ?? null
  while (sibling) {
    const card = sibling.querySelector("details")
    if (card instanceof HTMLDetailsElement && !stopFinished(card)) {
      revealStop(card)
      rememberPlaceAfterDelivery(card.dataset.stopId ?? "")
      return
    }
    sibling = sibling.nextElementSibling
  }
  rememberPlaceAfterDelivery(details.dataset.stopId ?? "")
}

function rememberPlaceAfterDelivery(stopId: string) {
  if (!stopId) return
  try {
    const day = sessionStorage.getItem("driver-screen-day") ?? ""
    if (day) rememberTourPlace(day, stopId, window.scrollY)
  } catch {
    // The next load still opens the first unfinished stop.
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
  return (
    card.dataset.localDelivered === "true" ||
    card.classList.contains("stop-done") ||
    card.classList.contains("opacity-60")
  )
}

export function deliverStopFromCard(input: {
  details: HTMLDetailsElement | null
  day: string
  stopId: string
  shopify: boolean
  reason?: string
}) {
  const at = new Date().toISOString()
  rememberDelivery(input.day, input.stopId, manualDeliveryRow({ at, shopify: input.shopify, reason: input.reason }))
  if (input.details) {
    paintLocalDelivery(input.details, at)
    if (input.reason && isDeliveryReason(input.reason)) paintApproachNote(input.details, input.reason)
    if (!unfinishedCustomer(input.details)) window.dispatchEvent(new Event("driver-go-home"))
    openAfterDelivery(input.details)
  }
  window.dispatchEvent(new Event("tour-queue"))
  void saveStopDelivered(input.stopId, input.shopify, input.day, at, input.reason ?? "")
    .then((result) => {
      if (result.ok) forgetDelivery(input.day, input.stopId)
    })
    .catch(() => {})
    .finally(() => window.dispatchEvent(new Event("tour-queue")))
  return at
}

export function GoHoldButton({
  destination,
  day,
  stopId,
  shopify,
}: {
  destination: string
  day: string
  stopId: string
  shopify: boolean
}) {
  const { t } = useDriverPhrase()
  const blocked = useRef(false)
  const card = useRef<HTMLDetailsElement | null>(null)
  const [reasonOpen, setReasonOpen] = useState(false)

  function startHold(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return
    blocked.current = false
    const anchor = event.currentTarget
    const started = performance.now()
    const startX = event.clientX
    const startY = event.clientY
    let moved = false
    const timer = window.setTimeout(() => {
      if (goPressAction({ heldMs: performance.now() - started, moved }) !== "open-reason") return
      blocked.current = true
      const details = anchor.closest("details")
      card.current = details instanceof HTMLDetailsElement ? details : null
      setReasonOpen(true)
      navigator.vibrate?.(15)
    }, GO_HOLD_MS)
    const move = (next: PointerEvent) => {
      if (Math.abs(next.clientX - startX) > 10 || Math.abs(next.clientY - startY) > 10) {
        moved = true
        window.clearTimeout(timer)
      }
    }
    const up = () => {
      window.clearTimeout(timer)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        data-go=""
        className={cn(goButtonClass, "select-none")}
        style={{ WebkitTouchCallout: "none", touchAction: "manipulation", userSelect: "none" }}
        onPointerDown={startHold}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => {
          if (blocked.current) return
          const details = event.currentTarget.closest("details")
          card.current = details instanceof HTMLDetailsElement ? details : null
          try {
            sessionStorage.setItem(`tour-leg:${day}`, stopId)
          } catch {
            // The phone can still open the next stop from the route order.
          }
          void notifyDeliveredCustomer(day, stopId)
          openMaps(destination)
        }}
      >
        Go
      </button>
      <p className="text-center text-xs text-muted-foreground">{t("goHold")}</p>
      {reasonOpen ? (
        <GoReasonDialog
          onClose={() => setReasonOpen(false)}
          onConfirm={(reason) => {
            deliverStopFromCard({
              details: card.current,
              day,
              stopId,
              shopify,
              reason,
            })
            setReasonOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}

function reasonLabel(reason: string, t: (key: "reasonCannotApproach" | "reasonCustomerAway" | "reasonNoAccess" | "reasonOther") => string) {
  if (reason === DELIVERY_REASON_CHOICES[0]) return t("reasonCannotApproach")
  if (reason === DELIVERY_REASON_CHOICES[1]) return t("reasonCustomerAway")
  if (reason === DELIVERY_REASON_CHOICES[2]) return t("reasonNoAccess")
  return t("reasonOther")
}

export function GoReasonDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void
  onConfirm: (reason: string) => void
}) {
  const { t } = useDriverPhrase()
  const [selected, setSelected] = useState("")
  const [armed, setArmed] = useState(false)
  const ready = reasonDialogConfirm(selected)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    function arm() {
      setArmed(true)
    }
    const armTimer = window.setTimeout(arm, 400)
    window.addEventListener("keydown", onKey)
    window.addEventListener("pointerup", arm)
    window.addEventListener("pointercancel", arm)
    return () => {
      window.clearTimeout(armTimer)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("pointerup", arm)
      window.removeEventListener("pointercancel", arm)
    }
  }, [onClose])

  if (typeof document === "undefined") return null

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/50 px-3 pt-10 pb-8">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="go-reason-title"
        className={cn(
          "w-full max-w-lg rounded-2xl bg-card p-4 text-card-foreground shadow-lg",
          !armed && "pointer-events-none",
        )}
      >
        <p id="go-reason-title" className="text-lg font-semibold">
          {t("goReasonTitle")}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          {DELIVERY_REASON_CHOICES.map((reason) => (
            <button
              key={reason}
              type="button"
              data-go-reason={reason}
              className={cn(
                buttonVariants({ size: "lg", variant: selected === reason ? "default" : "outline" }),
                "h-12 w-full text-base",
              )}
              onClick={() => setSelected(reason)}
            >
              {reasonLabel(reason, t)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={cn(buttonVariants({ size: "lg" }), "mt-4 h-12 w-full text-base")}
          disabled={!ready}
          onClick={() => {
            if (!ready) return
            onConfirm(ready)
          }}
        >
          {t("goReasonConfirm")}
        </button>
        <button
          type="button"
          className={cn(buttonVariants({ size: "lg", variant: "outline" }), "mt-2 h-12 w-full text-base")}
          onClick={onClose}
        >
          {t("cancel")}
        </button>
      </div>
    </div>,
    document.body,
  )
}

export function DeliveredTime({ at, locale }: { at: string; locale: string }) {
  const stamp = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    stamp.current?.closest("summary")?.querySelector("[data-local-time]")?.remove()
  }, [at])
  return (
    <span
      ref={stamp}
      data-delivered-time=""
      className="max-w-40 shrink-0 text-right text-xs text-muted-foreground"
    >
      {formatDriverTime(at, locale)}
    </span>
  )
}

export function paintApproachNote(details: HTMLDetailsElement, reason: string) {
  const body = details.querySelector(":scope > div")
  if (!body || body.querySelector("[data-approach-note]")) return
  const note = document.createElement("p")
  note.dataset.approachNote = "true"
  note.className = "mt-1 text-sm"
  note.textContent = reason
  body.prepend(note)
}

export function paintLocalDelivery(details: HTMLDetailsElement, at: string) {
  details.classList.add("stop-done", "border-0")
  details.classList.remove("opacity-60", "stop-open", "border", "border-2", "border-[3px]", "border-neutral-900", "border-black", "shadow-sm", "shadow-md", "ring-2", "ring-neutral-900/50")
  details.dataset.localDelivered = "true"
  const summary = details.querySelector("summary")
  if (!summary) return
  const action = localTimeStampAction({
    official: Boolean(summary.querySelector("[data-delivered-time]")),
    local: Boolean(summary.querySelector("[data-local-time]")),
  })
  if (action === "drop-local") {
    summary.querySelector("[data-local-time]")?.remove()
    return
  }
  if (action !== "add") return
  const stamp = document.createElement("span")
  stamp.dataset.localTime = "true"
  stamp.className = "max-w-40 shrink-0 text-right text-xs text-muted-foreground"
  const locale = details.closest("[data-driver-locale]")?.getAttribute("data-driver-locale") || "de-DE"
  stamp.textContent = formatDriverTime(at, locale)
  const chevron = summary.querySelector("svg")
  if (chevron) summary.insertBefore(stamp, chevron)
  else summary.append(stamp)
}
