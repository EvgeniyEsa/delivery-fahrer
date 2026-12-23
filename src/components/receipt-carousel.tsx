"use client"

import { useRef, useState, type ReactNode } from "react"

import { carouselIndex } from "@/lib/finance-carousel"

export function ReceiptCarousel<T extends { id: string }>({
  items,
  render,
}: {
  items: T[]
  render: (item: T, place: "center" | "side") => ReactNode
}) {
  const [active, setActive] = useState(0)
  const startX = useRef<number | null>(null)
  const current = Math.min(active, Math.max(0, items.length - 1))

  function move(step: number) {
    setActive((value) => carouselIndex(value, items.length, step))
  }

  if (items.length === 0) return null

  return (
    <div
      data-receipt-carousel=""
      className="flex min-w-0 max-w-full flex-col gap-2 overflow-hidden"
      onPointerDown={(event) => {
        startX.current = event.clientX
      }}
      onPointerUp={(event) => {
        if (startX.current == null) return
        const delta = event.clientX - startX.current
        startX.current = null
        if (delta <= -40) move(1)
        if (delta >= 40) move(-1)
      }}
    >
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Предыдущий документ" className="h-10 w-8 shrink-0 rounded-md bg-white text-lg ring-1 ring-foreground/15" onClick={() => move(-1)}>
          ‹
        </button>
        <div className="min-w-0 flex-1 overflow-hidden py-3">
          <div
            data-carousel-row=""
            className="flex items-center justify-center gap-1 transition-transform duration-300"
            style={{ transform: `translateX(${((items.length - 1) / 2 - current) * 28}px)` }}
          >
            {items.map((item, index) => {
              const center = index === current
              return (
                <button
                  key={item.id}
                  type="button"
                  data-carousel-item=""
                  data-carousel-card=""
                  data-carousel-center={center ? "" : undefined}
                  data-carousel-side={center ? undefined : ""}
                  className={center ? "z-10 h-[18.5rem] w-40 shrink-0 overflow-hidden rounded-md ring-2 ring-foreground/30" : "h-[18.5rem] w-40 shrink-0 overflow-hidden rounded-md opacity-80"}
                  onClick={() => setActive(index)}
                >
                  {render(item, center ? "center" : "side")}
                </button>
              )
            })}
          </div>
        </div>
        <button type="button" aria-label="Следующий документ" className="h-10 w-8 shrink-0 rounded-md bg-white text-lg ring-1 ring-foreground/15" onClick={() => move(1)}>
          ›
        </button>
      </div>
    </div>
  )
}
