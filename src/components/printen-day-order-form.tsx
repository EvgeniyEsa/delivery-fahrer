"use client"

import { useActionState, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"

import { savePrintenDayOrder, savePrintenItemOrder, type PrintenDayOrderState } from "@/app/printen/actions"
import { printenDragStarts } from "@/lib/printen-drag"
import { LieferscheinNote } from "@/components/lieferschein-note"
import { PhotoPreview } from "@/components/printen-item-photo"
import { Button } from "@/components/ui/button"
import type { OrderVersion } from "@/lib/order-changes"

type Item = {
  party: string
  item: string
  photo: string
  left: number
}

type Drag = {
  key: string
  pointer: number
  moved: boolean
  origin: Item[]
  originIndex: number
  slots: Array<{ key: string; party: string; top: number; height: number }>
}

export function PrintenDayOrderForm({
  day,
  dayLabel,
  items,
  saved,
  slipNumber,
  versions,
}: {
  day: string
  dayLabel: string
  items: Item[]
  saved: Record<string, number>
  slipNumber: string | null
  versions: OrderVersion[]
}) {
  const [state, action, pending] = useActionState(savePrintenDayOrder, null as PrintenDayOrderState)
  const [quantities, setQuantities] = useState(saved)
  const [custom, setCustom] = useState<string[] | null>(null)
  const [armed, setArmed] = useState(false)
  const [seenDay, setSeenDay] = useState(day)
  const forThisDay = state && state.day === day ? state : null
  if (seenDay !== day) {
    setSeenDay(day)
    setQuantities(saved)
    setArmed(false)
  }
  const savedAt = forThisDay?.ok ? (forThisDay.versions.at(-1)?.at ?? "saved") : ""
  const [seenSave, setSeenSave] = useState("")
  if (savedAt !== seenSave) {
    setSeenSave(savedAt)
    if (savedAt) setArmed(false)
  }
  const [lockHint, setLockHint] = useState(false)
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null)
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [orderError, setOrderError] = useState("")
  const rows = sortByCustom(items, custom)
  const orderList = useRef<HTMLDivElement>(null)
  const changeButton = useRef<HTMLDivElement>(null)
  const rowsRef = useRef(rows)
  const dragRef = useRef<Drag | null>(null)
  const endDrag = useRef<(() => void) | null>(null)
  const pointerY = useRef(0)
  const saveChain = useRef(Promise.resolve())
  const history = forThisDay?.ok ? forThisDay.versions : versions
  const hasSlip = Boolean(history.at(-1)?.lines.some((line) => line.quantity > 0))
  const review = hasSlip && !armed
  const lines = rows.flatMap((item) => {
    const quantity = quantities[`${item.party}\u0000${item.item}`] ?? 0
    if (quantity <= 0) return []
    return [{ name: item.item, quantity, unitPrice: null, bakery: item.party, image: item.photo }]
  })
  const parties = [...new Set(lines.flatMap((line) => (line.bakery ? [line.bakery] : [])))]

  useEffect(() => {
    rowsRef.current = rows
  }, [rows])

  useEffect(() => {
    if (!dragKey) return
    const timer = window.setInterval(() => {
      const y = pointerY.current
      if (y < 72) window.scrollBy(0, -18)
      else if (y > window.innerHeight - 72) window.scrollBy(0, 18)
      else return
      applyPointer(y)
    }, 32)
    return () => {
      window.clearInterval(timer)
    }
  }, [dragKey])

  useEffect(() => {
    return () => endDrag.current?.()
  }, [])

  function askBeforeChange() {
    setLockHint(true)
    changeButton.current?.scrollIntoView?.({ behavior: "smooth", block: "center" })
  }

  function beginChange(event: { preventDefault: () => void }) {
    event.preventDefault()
    setArmed(true)
    setLockHint(false)
    orderList.current?.scrollIntoView?.({ behavior: "smooth", block: "start" })
  }

  return (
    <form action={action} className="printen-arial flex flex-col gap-4">
      <input type="hidden" name="day" value={day} />
      {armed ? <input type="hidden" name="clear" value="1" /> : null}
      <p className="text-sm text-muted-foreground">
        Menge eintragen, die der Fahrer an diesem Tag bringt.
        <span className="hidden md:inline"> Zum Sortieren den Griff oder den Namen ziehen.</span> Dann Bestellung speichern.
      </p>
      <div ref={orderList} className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <div className="overflow-x-auto overscroll-x-contain">
          <div className="flex w-full items-center px-3 pt-3 sm:px-4">
            <div className="min-w-0 flex-1" />
            <div className="flex shrink-0 items-center gap-4 sm:gap-6">
              <span className="w-[6.5rem] shrink-0 sm:w-40" />
              <span className="w-10 text-right text-sm text-muted-foreground sm:w-14">Rest</span>
            </div>
          </div>
          {rows.map((item, index) => {
            const key = rowKey(item)
            const stripe = index % 2 === 0
            const tone = stripe ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-950"
            const heading = index === 0 || rows[index - 1]?.party !== item.party
            return (
              <div key={key}>
                {heading ? (
                  <h2 className="sticky left-0 z-10 w-max bg-card px-4 py-3 text-sm font-semibold">{item.party}</h2>
                ) : null}
                <div
                  data-printen-row={key}
                  className={`flex w-full items-center px-3 sm:px-4 ${tone} ${dragKey === key ? "relative z-20 shadow-md" : ""}`}
                >
                  <input type="hidden" name={`party-${index}`} value={item.party} />
                  <input type="hidden" name={`item-${index}`} value={item.item} />
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`${item.item} nach oben oder unten ziehen`}
                    className="mr-1 hidden h-11 w-11 shrink-0 cursor-grab items-center justify-center text-foreground select-none active:cursor-grabbing md:flex"
                    onPointerDown={(event) => startDrag(event, key)}
                    onKeyDown={(event) => shiftWithKey(event, key)}
                  >
                    <GripIcon />
                  </div>
                  <div className={`flex min-w-0 flex-1 items-center gap-2 overflow-hidden py-2 ${tone}`}>
                    {item.photo ? (
                      <button
                        type="button"
                        className="shrink-0"
                        aria-label={`${item.item} vergrößern`}
                        onClick={() => setZoom({ src: item.photo, label: item.item })}
                      >
                        <img src={item.photo} alt="" className="size-12 rounded-md object-cover" />
                      </button>
                    ) : null}
                    <span
                      className="min-w-0 break-words font-medium leading-snug select-none md:cursor-grab"
                      onPointerDown={(event) => startDrag(event, key)}
                    >
                      {item.item}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 py-2 sm:gap-6">
                    <Stepper
                      name={`qty-${index}`}
                      label={item.item}
                      value={quantities[key] ?? 0}
                      locked={review}
                      onLocked={askBeforeChange}
                      onChange={(quantity) => setQuantities((current) => ({ ...current, [key]: quantity }))}
                    />
                    <StockLeft item={item.item} stock={item.left} ordered={quantities[key] ?? 0} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {orderError ? <p className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">{orderError}</p> : null}
      {zoom ? <PhotoPreview src={zoom.src} label={zoom.label} onClose={() => setZoom(null)} /> : null}
      {forThisDay?.ok ? (
        <p role="status" className="rounded-xl bg-green-100 px-4 py-3 text-green-950">
          {forThisDay.pieces > 0
            ? `Bestellung gespeichert. Der Fahrer bringt am ${forThisDay.dayLabel}: ${forThisDay.pieces} Stück.`
            : `Bestellung gespeichert. Für den ${forThisDay.dayLabel} sind keine Printen eingetragen.`}
        </p>
      ) : null}
      {forThisDay && !forThisDay.ok ? (
        <p className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">{forThisDay.error}</p>
      ) : null}
      <LieferscheinNote
        number={slipNumber}
        customerName="Fahrer"
        address={parties.join(", ")}
        dayLabel={dayLabel}
        lines={lines}
        versions={history}
        showDelivery={false}
        footnote=""
      />
      {lockHint ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">
          Der Lieferschein ist schon erstellt. Zum Ändern bitte „Lieferschein ändern“ tippen.
        </p>
      ) : null}
      <div ref={changeButton}>
        {review ? (
          <Button
            type="button"
            size="lg"
            className={`h-12 w-full text-base ${lockHint ? "ring-2 ring-amber-500 ring-offset-2" : ""}`}
            disabled={pending}
            onClick={beginChange}
          >
            Lieferschein ändern
          </Button>
        ) : (
          <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={pending}>
            {pending ? "Wird gespeichert…" : hasSlip ? "Lieferschein speichern" : "Bestellung speichern"}
          </Button>
        )}
      </div>
    </form>
  )

  function startDrag(event: PointerEvent<HTMLElement>, key: string) {
    if (!printenDragStarts(event.pointerType, event.button)) return
    const root = orderList.current
    if (!root) return
    event.preventDefault()
    pointerY.current = event.clientY
    const list = rowsRef.current
    const nodes = [...root.querySelectorAll<HTMLElement>("[data-printen-row]")]
    const slots = nodes.flatMap((node, index) => {
      const rowKey = node.dataset.printenRow
      const item = list.find((row) => `${row.party}\u0000${row.item}` === rowKey) ?? list[index]
      if (!item) return []
      const box = node.getBoundingClientRect()
      return [{ key: `${item.party}\u0000${item.item}`, party: item.party, top: box.top + window.scrollY, height: box.height }]
    })
    const originIndex = slots.findIndex((slot) => slot.key === key)
    if (originIndex < 0) return
    endDrag.current?.()
    const pointer = event.pointerId
    const blockScroll = (touch: TouchEvent) => {
      if (touch.cancelable) touch.preventDefault()
    }
    const onMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId !== pointer) return
      if (move.cancelable) move.preventDefault()
      pointerY.current = move.clientY
      applyPointer(move.clientY)
    }
    const stop = () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
      window.removeEventListener("touchmove", blockScroll)
      if (endDrag.current === stop) endDrag.current = null
    }
    const onUp = (end: globalThis.PointerEvent) => {
      if (end.pointerId !== pointer) return
      stop()
      const drag = dragRef.current
      if (!drag || drag.pointer !== pointer) return
      const moved = drag.moved
      dragRef.current = null
      setDragKey(null)
      if (moved) void persist()
    }
    endDrag.current = stop
    dragRef.current = { key, pointer, moved: false, origin: list.slice(), originIndex, slots }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    window.addEventListener("touchmove", blockScroll, { passive: false })
    setDragKey(key)
  }

  function applyPointer(clientY: number) {
    const drag = dragRef.current
    if (!drag) return
    const y = clientY + window.scrollY
    let target = 0
    for (let index = 0; index < drag.slots.length; index += 1) {
      const slot = drag.slots[index]
      if (y > slot.top + slot.height / 2) target = index
    }
    const party = drag.slots[drag.originIndex]?.party
    let start = drag.originIndex
    let end = drag.originIndex
    while (start > 0 && drag.slots[start - 1]?.party === party) start -= 1
    while (end < drag.slots.length - 1 && drag.slots[end + 1]?.party === party) end += 1
    target = Math.min(end, Math.max(start, target))
    const next = placeRow(drag.origin, drag.originIndex, target)
    if (sameOrder(next, rowsRef.current)) return
    drag.moved = true
    rowsRef.current = next
    setCustom(next.map(rowKey))
  }

  function shiftWithKey(event: KeyboardEvent<HTMLElement>, key: string) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
    event.preventDefault()
    const list = rowsRef.current
    const index = list.findIndex((item) => rowKey(item) === key)
    const target = index + (event.key === "ArrowUp" ? -1 : 1)
    if (index < 0 || target < 0 || target >= list.length) return
    const next = placeRow(list, index, target)
    if (next === list) return
    rowsRef.current = next
    setCustom(next.map(rowKey))
    void persist()
  }

  function persist() {
    const order = rowsRef.current.map((item) => rowKey(item))
    saveChain.current = saveChain.current.then(async () => {
      const result = await savePrintenItemOrder(order)
      setOrderError(result.ok ? "" : result.error)
    })
  }
}

function StockLeft({ item, stock, ordered }: { item: string; stock: number; ordered: number }) {
  const left = stock - ordered
  const show = stock !== 0 || ordered !== 0
  return (
    <span
      className={`w-10 shrink-0 text-right text-sm tabular-nums sm:w-14 ${left < 0 ? "text-destructive" : ""}`}
      aria-label={show ? `Rest ${item} ${left}` : undefined}
    >
      {show ? left : ""}
    </span>
  )
}

function Stepper({
  name,
  label,
  value,
  locked,
  onLocked,
  onChange,
}: {
  name: string
  label: string
  value: number
  locked: boolean
  onLocked: () => void
  onChange: (quantity: number) => void
}) {
  function setQuantity(next: number) {
    if (locked) {
      onLocked()
      return
    }
    if (!Number.isInteger(next)) return
    onChange(Math.min(999, Math.max(0, next)))
  }

  return (
    <div className="flex w-[6.5rem] shrink-0 items-center gap-1 sm:w-40 sm:gap-2">
      <button
        type="button"
        aria-label={`${label} weniger`}
        disabled={value <= 0}
        onClick={() => setQuantity(value - 1)}
        className="size-8 shrink-0 rounded-lg border bg-background text-lg leading-none disabled:opacity-40 sm:size-11 sm:rounded-xl sm:text-2xl"
      >
        −
      </button>
      <input
        name={name}
        value={value === 0 ? "" : String(value)}
        inputMode="numeric"
        aria-label={`Menge ${label}`}
        onChange={(event) => {
          const raw = event.target.value.trim()
          if (raw === "") {
            setQuantity(0)
            return
          }
          if (!/^\d{1,3}$/.test(raw)) return
          setQuantity(Number(raw))
        }}
        className="h-8 w-8 rounded-lg border bg-background text-center text-base tabular-nums sm:h-11 sm:w-14 sm:rounded-xl sm:text-lg"
      />
      <button
        type="button"
        aria-label={`${label} mehr`}
        onClick={() => setQuantity(value + 1)}
        className="size-8 shrink-0 rounded-lg border bg-background text-lg leading-none sm:size-11 sm:rounded-xl sm:text-2xl"
      >
        +
      </button>
    </div>
  )
}

function rowKey(item: { party: string; item: string }) {
  return `${item.party}\u0000${item.item}`
}

function placeRow(list: Item[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return list
  if (list[from]?.party !== list[to]?.party) return list
  const next = list.slice()
  const [row] = next.splice(from, 1)
  next.splice(to, 0, row)
  return next
}

function sameOrder(left: Item[], right: Item[]) {
  return left.length === right.length && left.every((item, index) => item.party === right[index]?.party && item.item === right[index]?.item)
}

function sortByCustom(items: Item[], custom: string[] | null) {
  if (!custom) return items
  const rank = new Map(custom.map((key, index) => [key, index]))
  const parties: string[] = []
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    const group = groups.get(item.party)
    if (group) group.push(item)
    else {
      parties.push(item.party)
      groups.set(item.party, [item])
    }
  }
  return parties.flatMap((party) =>
    (groups.get(party) ?? []).slice().sort((left, right) => {
      const leftRank = rank.get(rowKey(left))
      const rightRank = rank.get(rowKey(right))
      if (leftRank == null && rightRank == null) return 0
      if (leftRank == null) return 1
      if (rightRank == null) return -1
      return leftRank - rightRank
    }),
  )
}

function GripIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
      <path
        fill="currentColor"
        d="M7 4h2v2H7zm4 0h2v2h-2zM7 9h2v2H7zm4 0h2v2h-2zM7 14h2v2H7zm4 0h2v2h-2z"
      />
    </svg>
  )
}
