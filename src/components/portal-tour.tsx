"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"

import {
  PORTAL_TOUR_PAUSE_CLOSE,
  PORTAL_TOUR_PAUSE_FROM,
  PORTAL_TOUR_PAUSE_OPEN,
  PORTAL_TOUR_PAUSE_TO,
  PORTAL_TOUR_REPEAT_CLOSE,
  PORTAL_TOUR_REPEAT_OPEN,
  PORTAL_TOUR_SEEN,
  PORTAL_TOUR_START,
  portalTourSelector,
  portalTourShouldAutoStart,
  portalTourSteps,
  portalTourStorageKey,
  resolveTourTarget,
  targetNeedsScroll,
  tourCardPlace,
  tourScrollDelta,
  visibleTourSteps,
  type PortalTourKind,
  type PortalTourStep,
  type TourRect,
  type TourView,
} from "@/lib/portal-tour"

function viewBox(): TourView {
  return {
    top: 0,
    left: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
    width: window.innerWidth,
    height: window.innerHeight,
  }
}

function asRect(rect: DOMRect): TourRect {
  return {
    top: rect.top,
    bottom: rect.bottom,
    left: rect.left,
    right: rect.right,
    width: rect.width,
    height: rect.height,
  }
}

function findTourNode(name: string) {
  return document.querySelector(portalTourSelector(name))
}

function currentSteps(kind: PortalTourKind) {
  return visibleTourSteps(portalTourSteps(kind), (name) => Boolean(findTourNode(name)))
}

function stepTarget(step: PortalTourStep) {
  const name = resolveTourTarget(step, (item) => Boolean(findTourNode(item)))
  return name ? findTourNode(name) : null
}

function scrollTargetIntoTourView(node: HTMLElement, cardHeight: number) {
  const rect = asRect(node.getBoundingClientRect())
  const delta = tourScrollDelta(rect, viewBox(), cardHeight)
  if (delta === 0) return
  const before = window.scrollY
  window.scrollBy(0, delta)
  if (Math.abs(window.scrollY - before) < 1) {
    node.scrollIntoView({ behavior: "auto", block: "center", inline: "nearest" })
  }
}

export function PortalTour({ kind }: { kind: PortalTourKind }) {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const [steps, setSteps] = useState<PortalTourStep[]>([])
  const [spot, setSpot] = useState<TourRect | null>(null)
  const [card, setCard] = useState({ top: 16, left: 16 })
  const cardNode = useRef<HTMLDivElement>(null)
  const [anchor, setAnchor] = useState(0)

  function start() {
    const next = currentSteps(kind)
    if (next.length === 0) return
    setSteps(next)
    setIndex(0)
    setOpen(true)
  }

  function finish() {
    setOpen(false)
    window.dispatchEvent(new Event(PORTAL_TOUR_REPEAT_CLOSE))
    window.dispatchEvent(new Event(PORTAL_TOUR_PAUSE_CLOSE))
    try {
      window.localStorage.setItem(portalTourStorageKey(kind), PORTAL_TOUR_SEEN)
    } catch {
      /* private mode still closes the tour */
    }
  }

  useEffect(() => {
    const force = new URLSearchParams(window.location.search).get("tour") === "1"
    let seen: string | null = null
    try {
      seen = window.localStorage.getItem(portalTourStorageKey(kind))
    } catch {
      seen = null
    }
    if (portalTourShouldAutoStart(seen, force)) start()
    const onStart = () => start()
    window.addEventListener(PORTAL_TOUR_START, onStart)
    return () => window.removeEventListener(PORTAL_TOUR_START, onStart)
  }, [kind])

  useEffect(() => {
    if (!open || kind !== "abo") return
    const step = steps[index]
    window.dispatchEvent(new Event(step?.id === "repeat" ? PORTAL_TOUR_REPEAT_OPEN : PORTAL_TOUR_REPEAT_CLOSE))
    const pauseEvent =
      step?.id === "pause-open"
        ? PORTAL_TOUR_PAUSE_OPEN
        : step?.id === "pause-from"
          ? PORTAL_TOUR_PAUSE_FROM
          : step?.id === "pause-to"
            ? PORTAL_TOUR_PAUSE_TO
            : PORTAL_TOUR_PAUSE_CLOSE
    window.dispatchEvent(new Event(pauseEvent))
  }, [open, index, steps, kind])

  useLayoutEffect(() => {
    if (!open) return
    const step = steps[index]
    if (!step) return
    const node = stepTarget(step)
    if (!(node instanceof HTMLElement)) {
      const retry = window.setTimeout(() => setAnchor((current) => current + 1), 40)
      return () => window.clearTimeout(retry)
    }

    const place = () => {
      const rect = asRect(node.getBoundingClientRect())
      const view = viewBox()
      setSpot(rect)
      const width = Math.min(352, view.width - 16)
      const height = cardNode.current?.getBoundingClientRect().height || 220
      setCard(tourCardPlace(rect, { width, height }, view))
    }

    const bringIntoView = () => {
      const height = cardNode.current?.getBoundingClientRect().height || 220
      scrollTargetIntoTourView(node, height)
      place()
    }

    bringIntoView()
    const frame = window.requestAnimationFrame(bringIntoView)
    const onMove = () => place()
    window.addEventListener("scroll", onMove, true)
    window.addEventListener("resize", onMove)
    const timer = window.setInterval(place, 120)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("scroll", onMove, true)
      window.removeEventListener("resize", onMove)
      window.clearInterval(timer)
    }
  }, [open, index, steps, anchor])

  if (!open || steps.length === 0) return null
  const step = steps[index]
  if (!step) return null
  const last = index >= steps.length - 1
  const cardWidth = typeof window === "undefined" ? 352 : Math.min(352, window.innerWidth - 16)

  return (
    <div className="fixed inset-0 z-[80]" data-portal-tour={kind}>
      <div className="absolute inset-0" />
      {spot ? (
        <div
          className="pointer-events-none fixed rounded-xl ring-2 ring-white"
          style={{
            top: spot.top,
            left: spot.left,
            width: spot.width,
            height: spot.height,
            boxShadow: "0 0 0 9999px rgba(24, 24, 27, 0.45)",
          }}
        />
      ) : (
        <div className="absolute inset-0 bg-zinc-900/45" />
      )}
      <div
        ref={cardNode}
        role="dialog"
        aria-modal="true"
        aria-labelledby="portal-tour-title"
        className="fixed z-[81] rounded-xl bg-white p-4 text-zinc-950 shadow-lg"
        style={{ top: card.top, left: card.left, width: cardWidth }}
      >
        <h2 id="portal-tour-title" className="text-base font-semibold">
          {step.title}
        </h2>
        <p className="mt-2 text-sm text-zinc-700">{step.text}</p>
        <p className="mt-3 text-sm text-zinc-500">
          Schritt {index + 1} von {steps.length}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="min-h-11 text-sm text-sky-800 underline underline-offset-4" onClick={finish}>
            Tour überspringen
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              className="min-h-11 rounded-full border border-sky-700 px-4 text-sm text-sky-800 disabled:opacity-40"
              disabled={index === 0}
              onClick={() => setIndex((current) => Math.max(0, current - 1))}
            >
              Zurück
            </button>
            <button
              type="button"
              className="min-h-11 rounded-full bg-sky-700 px-4 text-sm text-white"
              onClick={() => {
                if (last) finish()
                else setIndex((current) => current + 1)
              }}
            >
              {last ? "Fertig" : "Weiter"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
