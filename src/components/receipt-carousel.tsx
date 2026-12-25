"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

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
  const centerRef = useRef<HTMLDivElement | null>(null)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const current = Math.min(active, Math.max(0, items.length - 1))
  const firstId = items[0]?.id ?? ""

  function move(step: number) {
    setActive((value) => carouselIndex(value, items.length, step))
  }

  useEffect(() => {
    setActive(0)
  }, [firstId])

  useEffect(() => {
    const scroller = scrollerRef.current
    const center = centerRef.current
    if (!scroller || !center) return
    const left = center.offsetLeft - (scroller.clientWidth - center.clientWidth) / 2
    scroller.scrollTo({ left: Math.max(0, left), behavior: "smooth" })
  }, [current, items.length])

  if (items.length === 0) return null

  return (
    <div
      data-receipt-carousel=""
      className="flex min-w-0 max-w-full flex-col gap-2 overflow-visible"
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
      <p className="text-center text-sm text-muted-foreground">
        Чек {current + 1} из {items.length}. Листайте стрелками или нажмите соседний чек. Нажмите на картинку, чтобы открыть чек.
      </p>
      <div className="flex items-start gap-2">
        <button type="button" aria-label="Предыдущий документ" className="mt-16 h-10 w-8 shrink-0 rounded-md bg-white text-lg ring-1 ring-foreground/15" onClick={() => move(-1)}>
          ‹
        </button>
        <div ref={scrollerRef} data-carousel-scroll="" className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden py-1">
          <div data-carousel-row="" className="flex flex-row items-start justify-start gap-2">
            {items.map((item, index) => {
              const center = index === current
              if (center) {
                return (
                  <div
                    key={item.id}
                    ref={centerRef}
                    data-carousel-item=""
                    data-carousel-card=""
                    data-carousel-center=""
                    className="w-56 max-w-full shrink-0 overflow-visible rounded-md ring-2 ring-foreground/30"
                  >
                    {render(item, "center")}
                  </div>
                )
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  data-carousel-item=""
                  data-carousel-card=""
                  data-carousel-side=""
                  className="w-28 shrink-0 overflow-visible rounded-md opacity-80"
                  onClick={() => setActive(index)}
                >
                  {render(item, "side")}
                </button>
              )
            })}
          </div>
        </div>
        <button type="button" aria-label="Следующий документ" className="mt-16 h-10 w-8 shrink-0 rounded-md bg-white text-lg ring-1 ring-foreground/15" onClick={() => move(1)}>
          ›
        </button>
      </div>
    </div>
  )
}
