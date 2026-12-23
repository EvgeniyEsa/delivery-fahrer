"use client"

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react"

import { useCollectedOnRoad, useDriverDelivering } from "@/components/collected-goods"
import { useDriverPhrase } from "@/components/driver-prefs"
import { placeDriverFitPeek } from "@/lib/driver-fit-peek"
import { driverStopMapShown } from "@/lib/driver-stop-map-visible"
import {
  DRIVER_SPLIT_HANDLE,
  driverFitCardPaneHeight,
  driverFitMapFromDrag,
  driverFitMapHeight,
} from "@/lib/driver-stop-split"

export function DriverStopStack({ map, card }: { map: ReactNode; card: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  const mapPane = useRef<HTMLDivElement>(null)
  const cardPane = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    startX: number
    startY: number
    height: number
    startMap: number
  } | null>(null)
  const holdScroll = useRef<number | null>(null)
  const [open, setOpen] = useState(false)
  const [mapPx, setMapPx] = useState<number | null>(null)
  const [cardHeight, setCardHeight] = useState(0)
  const [viewHeight, setViewHeight] = useState(() => (typeof window === "undefined" ? 0 : window.innerHeight))
  const onRoad = useCollectedOnRoad()
  const deliveryStarted = useDriverDelivering()
  const { t } = useDriverPhrase()
  const shownMap = driverStopMapShown({ onRoad, deliveryStarted }) ? map : null
  const fit = open && Boolean(shownMap)
  const fittedMap = driverFitMapHeight({
    viewHeight,
    cardHeight,
    requestedMap: mapPx,
  })

  useEffect(() => {
    const details = root.current?.querySelector("details")
    if (!details) return
    const sync = () => setOpen(details.open)
    sync()
    details.addEventListener("toggle", sync)
    return () => details.removeEventListener("toggle", sync)
  }, [])

  useLayoutEffect(() => {
    if (!fit) return
    const measure = () => {
      setViewHeight(window.innerHeight)
      setCardHeight(cardPane.current?.scrollHeight ?? 0)
    }
    measure()
    const observer = new ResizeObserver(measure)
    if (cardPane.current) observer.observe(cardPane.current)
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [fit])

  useEffect(() => {
    if (!fit || !root.current || holdScroll.current != null) return
    placeDriverFitPeek(root.current)
  }, [fit, fittedMap, cardHeight])

  function paneSize() {
    const box = root.current?.getBoundingClientRect()
    return {
      width: box?.width ?? 0,
      height: typeof window === "undefined" ? 0 : window.innerHeight,
    }
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault()
    const size = paneSize()
    if (root.current) placeDriverFitPeek(root.current)
    holdScroll.current = window.scrollY
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      height: size.height,
      startMap: fittedMap,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current
    if (!start) return
    event.preventDefault()
    setMapPx(
      driverFitMapFromDrag({
        startMap: start.startMap,
        startX: start.startX,
        startY: start.startY,
        x: event.clientX,
        y: event.clientY,
        viewHeight: start.height,
        cardHeight: cardPane.current?.getBoundingClientRect().height ?? cardHeight,
      }),
    )
    if (holdScroll.current != null) window.scrollTo(0, holdScroll.current)
  }

  function endDrag() {
    drag.current = null
    holdScroll.current = null
    if (root.current) placeDriverFitPeek(root.current)
  }

  const mapHeight = fit ? `${fittedMap}px` : undefined
  const cardScrolls = fit && cardHeight + DRIVER_SPLIT_HANDLE >= viewHeight
  const cardPaneHeight = cardScrolls ? driverFitCardPaneHeight(viewHeight, fittedMap) : undefined

  return (
    <div
      ref={root}
      data-driver-stop-stack=""
      data-driver-fit={fit ? "" : undefined}
      className="flex flex-col touch-pan-y"
    >
      {fit ? (
        <div
          ref={mapPane}
          data-driver-split-map=""
          style={{ height: mapHeight }}
        >
          {shownMap}
        </div>
      ) : open ? (
        shownMap
      ) : null}
      {fit ? (
        <button
          type="button"
          data-driver-split=""
          role="separator"
          aria-orientation="horizontal"
          aria-label={t("stopSplit")}
          className="flex w-full touch-none items-center justify-center bg-white"
          style={{ minHeight: DRIVER_SPLIT_HANDLE, height: DRIVER_SPLIT_HANDLE }}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span data-driver-split-dots="" className="flex items-center justify-center gap-0.5" aria-hidden>
            <span className="size-1 rounded-full bg-neutral-800" />
            <span className="size-1 rounded-full bg-neutral-800" />
            <span className="size-1 rounded-full bg-neutral-800" />
          </span>
        </button>
      ) : null}
      <div
        ref={cardPane}
        data-driver-stop-card=""
        data-card-open={open ? "true" : "false"}
        className={fit ? "touch-pan-y" : undefined}
        style={
          cardPaneHeight
            ? { maxHeight: `${cardPaneHeight}px`, overflowY: "auto" }
            : undefined
        }
      >
        {card}
      </div>
    </div>
  )
}
