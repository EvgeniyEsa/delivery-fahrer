"use client"

import { useRef, type ComponentProps, type PointerEvent } from "react"

import { placeDriverFitPeek } from "@/lib/driver-fit-peek"
import { DRIVER_SCROLL, driverScrollTarget, goScroll } from "@/lib/driver-scroll"
import { rememberScreen } from "@/lib/tour-device"

export function StableDetails({ style, onPointerDown, onToggle, ...props }: ComponentProps<"details">) {
  const lock = useRef(0)

  function hold(event: PointerEvent<HTMLDetailsElement>) {
    const summary = event.currentTarget.querySelector("summary")
    if (!summary || !(event.target instanceof Node) || !summary.contains(event.target)) return
    const startY = event.clientY
    const top = summary.getBoundingClientRect().top
    let moved = false
    const movedAway = (move: globalThis.PointerEvent) => {
      if (Math.abs(move.clientY - startY) > 6) moved = true
    }
    const details = event.currentTarget
    const openingCustomer =
      !details.open && details.hasAttribute("data-stop-id") && !details.hasAttribute("data-pickup")
    const finish = () => {
      window.removeEventListener("pointermove", movedAway)
      window.removeEventListener("pointercancel", cancel)
      if (moved) return
      if (openingCustomer) {
        requestAnimationFrame(() => {
          if (details.open) revealStop(details)
        })
        return
      }
      keepSummaryInPlace(summary, top, lock)
    }
    const cancel = () => {
      moved = true
      window.removeEventListener("pointermove", movedAway)
      window.removeEventListener("pointerup", finish)
    }
    window.addEventListener("pointermove", movedAway, { passive: true })
    window.addEventListener("pointerup", finish, { once: true })
    window.addEventListener("pointercancel", cancel, { once: true })
  }

  return (
    <details
      {...props}
      style={{ overflowAnchor: "none", ...style }}
      onToggle={(event) => {
        onToggle?.(event)
        const details = event.currentTarget
        if (!details.open || !details.hasAttribute("data-stop-id") || details.hasAttribute("data-pickup")) return
        revealStop(details)
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event)
        hold(event)
      }}
    />
  )
}

let pinLock = 0

export function revealStop(card: HTMLDetailsElement) {
  const stopId = card.dataset.stopId
  if (stopId) {
    let day = ""
    try {
      day = sessionStorage.getItem("driver-screen-day") ?? ""
    } catch {
      day = ""
    }
    if (day) rememberScreen(day, stopId)
  }
  const root = card.closest("ul")
  if (root) {
    for (const other of root.querySelectorAll("details[data-stop]")) {
      if (other instanceof HTMLDetailsElement && other !== card) other.open = false
    }
  }
  card.open = true
  const id = ++pinLock
  let frames = 0
  const place = () => {
    if (pinLock !== id) return
    const fit = card.closest("[data-driver-fit]")
    if (fit instanceof HTMLElement) {
      placeDriverFitPeek(fit)
      return
    }
    if (card.closest("[data-driver-stop-stack]") && frames < 36) {
      frames += 1
      requestAnimationFrame(place)
      return
    }
    const go = card.querySelector<HTMLElement>("[data-go]")
    const confirm = card.querySelector<HTMLElement>("[data-confirm]")
    const kind = driverScrollTarget(Boolean(go), Boolean(confirm))
    if (kind === "card" && frames < 36) {
      frames += 1
      requestAnimationFrame(place)
      return
    }
    if (kind === "confirm") {
      confirm?.scrollIntoView(DRIVER_SCROLL)
      return
    }
    if (kind === "go" && go) {
      placeGo(card, go)
      return
    }
    card.scrollIntoView({ behavior: "smooth", block: "nearest" })
  }
  requestAnimationFrame(place)
}

function placeGo(card: HTMLElement, go: HTMLElement) {
  const scroller = scrollingParent(go)
  const frame = scroller
    ? scroller.getBoundingClientRect()
    : { top: 0, height: window.innerHeight }
  const header = card.querySelector("summary") ?? card
  const headerBox = header.getBoundingClientRect()
  const goBox = go.getBoundingClientRect()
  const scrollTop = scroller ? scroller.scrollTop : window.scrollY
  const plan = goScroll({
    itemCount: Number(card.dataset.items) || card.querySelectorAll("[data-good]").length,
    cardHeight: card.getBoundingClientRect().height,
    viewHeight: frame.height,
    headerTop: headerBox.top - frame.top,
    goTop: goBox.top - frame.top,
    goHeight: goBox.height,
    scrollTop,
  })
  if (plan.kind === "nearest") {
    card.scrollIntoView({ behavior: "smooth", block: "nearest" })
    return
  }
  if (scroller) scroller.scrollTo({ top: plan.top, behavior: "smooth" })
  else window.scrollTo({ top: plan.top, behavior: "smooth" })
}

function keepSummaryInPlace(
  summary: HTMLElement,
  top: number,
  lock: { current: number },
) {
  const id = lock.current + 1
  lock.current = id
  let frames = 0
  const correct = () => {
    if (lock.current !== id) return
    const delta = summary.getBoundingClientRect().top - top
    if (Math.abs(delta) > 1) {
      const scroller = scrollingParent(summary)
      if (scroller) scroller.scrollTop += delta
      else window.scrollBy(0, delta)
    }
    frames += 1
    if (frames < 12) requestAnimationFrame(correct)
  }
  requestAnimationFrame(correct)
}

function scrollingParent(node: HTMLElement) {
  let current = node.parentElement
  while (current && current !== document.body && current !== document.documentElement) {
    const style = getComputedStyle(current)
    if (
      /(auto|scroll|overlay)/.test(style.overflowY) &&
      current.scrollHeight > current.clientHeight + 1
    ) {
      return current
    }
    current = current.parentElement
  }
  return null
}
