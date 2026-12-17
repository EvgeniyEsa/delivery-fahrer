"use client"

import { useEffect, useRef, useState } from "react"

import type { LedgerEntry } from "@/lib/printen-ledger-types"
import { formatPrice } from "@/lib/product-types"

const MONEY_OUT = "text-red-600 dark:text-red-400"

export function DocumentCarousel({
  documents,
  onOpen,
}: {
  documents: LedgerEntry[]
  onOpen: (index: number) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const scrollAt = useRef(0)
  const [center, setCenter] = useState(0)
  const key = documents.map((item) => item.id).join("|")

  useEffect(() => {
    const root = scroller.current
    if (!root) return
    const onScroll = () => setCenter(readCenter())
    root.addEventListener("scroll", onScroll, { passive: true })
    root.addEventListener("scrollend", onScroll)
    moveTo(0, "auto")
    return () => {
      root.removeEventListener("scroll", onScroll)
      root.removeEventListener("scrollend", onScroll)
    }
  }, [key])

  function readCenter() {
    const root = scroller.current
    if (!root) return 0
    const bounds = root.getBoundingClientRect()
    const middle = bounds.left + bounds.width / 2
    const cards = [...root.querySelectorAll<HTMLElement>("[data-card]")]
    let next = 0
    let nearest = Number.POSITIVE_INFINITY
    cards.forEach((card, index) => {
      const rect = card.getBoundingClientRect()
      const distance = Math.abs(rect.left + rect.width / 2 - middle)
      if (distance < nearest) {
        nearest = distance
        next = index
      }
    })
    return next
  }

  function moveTo(index: number, behavior: ScrollBehavior) {
    const root = scroller.current
    const card = root?.querySelectorAll<HTMLElement>("[data-card]")[index]
    if (!root || !card) return
    const rootRect = root.getBoundingClientRect()
    const cardRect = card.getBoundingClientRect()
    root.scrollTo({
      left: root.scrollLeft + cardRect.left + cardRect.width / 2 - (rootRect.left + rootRect.width / 2),
      behavior,
    })
  }

  function focus(index: number) {
    setCenter(index)
    moveTo(index, "smooth")
  }

  const current = documents[center]

  return (
    <div className="border-t bg-muted/30 py-4">
      <div
        ref={scroller}
        onPointerDown={() => {
          scrollAt.current = scroller.current?.scrollLeft ?? 0
        }}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-[14%] px-[14%] pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {documents.map((item, index) => {
          const active = index === center
          return (
            <div key={item.id} data-card className="w-[72%] max-w-md shrink-0 snap-center">
              <div
                role="button"
                tabIndex={0}
                aria-current={active ? "true" : undefined}
                aria-label={item.item}
                onClick={() => {
                  if (Math.abs((scroller.current?.scrollLeft ?? 0) - scrollAt.current) > 6) return
                  if (active) onOpen(index)
                  else focus(index)
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return
                  event.preventDefault()
                  if (active) onOpen(index)
                  else focus(index)
                }}
                className={`cursor-pointer overflow-hidden rounded-2xl bg-card text-left shadow-sm ring-1 ring-foreground/10 transition duration-200 ${
                  active ? "scale-100 opacity-100" : "scale-[0.9] opacity-55"
                }`}
              >
                <div className="flex items-start justify-between gap-3 px-3 pt-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.item}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {item.label} · {item.party}
                    </p>
                  </div>
                  <p className={`shrink-0 text-sm tabular-nums ${MONEY_OUT}`}>{formatPrice(item.amount)}</p>
                </div>
                <DocumentSheet entry={item} className="pointer-events-none mt-2 h-72" />
              </div>
            </div>
          )
        })}
      </div>
      <p className="mt-3 px-4 text-center text-sm text-muted-foreground">
        {current ? `${center + 1} из ${documents.length}. Листайте. Нажмите центральный документ, чтобы увеличить.` : ""}
      </p>
    </div>
  )
}

export function DocumentStage({
  documents,
  index,
  onIndex,
  onClose,
}: {
  documents: LedgerEntry[]
  index: number
  onIndex: (index: number) => void
  onClose: () => void
}) {
  const entry = documents[index]
  const startX = useRef<number | null>(null)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
      if (event.key === "ArrowRight") onIndex(Math.min(documents.length - 1, index + 1))
      if (event.key === "ArrowLeft") onIndex(Math.max(0, index - 1))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [documents.length, index, onClose, onIndex])

  if (!entry) return null

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label={entry.item}
      onClick={onClose}
      onPointerDown={(event) => {
        startX.current = event.clientX
      }}
      onPointerUp={(event) => {
        if (startX.current == null) return
        const delta = event.clientX - startX.current
        startX.current = null
        if (delta > 50) onIndex(Math.max(0, index - 1))
        else if (delta < -50) onIndex(Math.min(documents.length - 1, index + 1))
      }}
    >
      <header className="flex items-start justify-between gap-3 px-4 py-3 text-white" onClick={(event) => event.stopPropagation()}>
        <div className="min-w-0">
          <p className="truncate font-medium">{entry.item}</p>
          <p className="truncate text-sm text-white/70">
            {entry.label} · {entry.party} · {formatPrice(entry.amount)} · {index + 1} из {documents.length}
          </p>
        </div>
        <button type="button" onClick={onClose} className="shrink-0 rounded-lg px-3 py-2 text-sm">
          Закрыть
        </button>
      </header>
      <div className="flex min-h-0 flex-1 items-center gap-2 px-2 pb-4" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          aria-label="Предыдущий документ"
          disabled={index === 0}
          onClick={() => onIndex(index - 1)}
          className="hidden size-11 shrink-0 rounded-full bg-white/15 text-2xl text-white disabled:opacity-30 sm:block"
        >
          ‹
        </button>
        <DocumentSheet entry={entry} className="pointer-events-none h-full min-h-0 flex-1 rounded-xl" />
        <button
          type="button"
          aria-label="Следующий документ"
          disabled={index === documents.length - 1}
          onClick={() => onIndex(index + 1)}
          className="hidden size-11 shrink-0 rounded-full bg-white/15 text-2xl text-white disabled:opacity-30 sm:block"
        >
          ›
        </button>
      </div>
    </div>
  )
}

function DocumentSheet({ entry, className }: { entry: LedgerEntry; className: string }) {
  if (!entry.documentId) {
    return (
      <div className={`flex items-center justify-center bg-white px-6 text-center text-sm text-zinc-500 ${className}`}>
        Файл не загружался. В учёте есть запись: {entry.item}, {formatPrice(entry.amount)}.
      </div>
    )
  }
  const src = `/printen-document?id=${entry.documentId}`
  return (
    <object data={`${src}#view=FitH`} type="application/pdf" className={`bg-white ${className}`}>
      <img src={src} alt={entry.item} className="h-full w-full object-contain" />
    </object>
  )
}
