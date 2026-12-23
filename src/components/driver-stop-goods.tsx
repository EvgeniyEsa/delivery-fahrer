"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"

import { useDriverPhrase } from "@/components/driver-prefs"
import { goodsSwipeCloses } from "@/lib/driver-stop-split"

export const StopGoodsOpenContext = createContext(true)

export function useStopGoodsOpen() {
  return useContext(StopGoodsOpenContext)
}

export function DriverStopGoods({
  children,
  after,
  startOpen = false,
  hideToggle = false,
}: {
  children: ReactNode
  after?: ReactNode
  startOpen?: boolean
  hideToggle?: boolean
}) {
  const [open, setOpen] = useState(startOpen)
  const { t } = useDriverPhrase()
  const swipe = useRef<{ x: number; y: number; scroll: number } | null>(null)
  const shown = hideToggle ? startOpen : open

  useEffect(() => {
    setOpen(startOpen)
  }, [startOpen])

  return (
    <StopGoodsOpenContext.Provider value={shown}>
      <div data-stop-goods="" className="mt-2">
        {hideToggle ? null : (
        <button
          type="button"
          data-stop-goods-toggle=""
          data-stop-goods-collapse={open ? "" : undefined}
          aria-expanded={open}
          className="sticky top-0 z-10 flex h-11 w-full items-center justify-center rounded-lg border border-black/20 bg-white/90 text-base font-semibold text-neutral-950"
          onClick={() => setOpen((current) => !current)}
        >
          {open ? t("stopGoodsClose") : t("stopGoods")}
        </button>
        )}
        {shown ? (
          <div
            data-stop-goods-list=""
            onPointerDown={(event) => {
              swipe.current = {
                x: event.clientX,
                y: event.clientY,
                scroll: event.currentTarget.scrollTop,
              }
            }}
            onPointerUp={(event) => {
              const start = swipe.current
              swipe.current = null
              if (!start || event.currentTarget.scrollTop !== start.scroll) return
              if (goodsSwipeCloses({ startX: start.x, startY: start.y, x: event.clientX, y: event.clientY })) {
                setOpen(false)
              }
            }}
            onPointerCancel={() => {
              swipe.current = null
            }}
          >
            {children}
          </div>
        ) : null}
      </div>
      {after}
    </StopGoodsOpenContext.Provider>
  )
}
