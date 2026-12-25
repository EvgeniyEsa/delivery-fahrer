"use client"

import { useRouter } from "next/navigation"
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react"

import { createPrintenProduct, deletePrintenProduct, renamePrintenStockName, setLedgerRemainder } from "@/app/(dashboard)/ledger/actions"
import { AuszugCategorySelect } from "@/components/auszug-category-select"
import { savePrintenStockOrder } from "@/app/printen/actions"
import { DocumentCarousel, DocumentStage } from "@/components/document-carousel"
import { PrintenDriverList } from "@/components/printen-driver-list"
import { PrintenItemPhoto } from "@/components/printen-item-photo"
import { PrintenPeriodChoice } from "@/components/printen-period-choice"
import { PrintenPortalNav } from "@/components/printen-portal-nav"
import { printenReceiptVatTotal } from "@/lib/printen-finance"
import { printenPeriodMonths, printenPeriodSummary, type PrintenPeriodOrder } from "@/lib/printen-period"
import { Button } from "@/components/ui/button"
import { hiddenPrintenKonfekt, type LedgerEntry, type LedgerKind, type StockRow } from "@/lib/printen-ledger-types"
import type { AuszugLine } from "@/lib/finance-auszug"
import type { PrintenPickupLine } from "@/lib/printen-pickup"
import type { PrintenPrice } from "@/lib/printen-prices"
import type { AmazonSaleLine } from "@/lib/printen-profit"
import { formatPrice } from "@/lib/product-types"

const MONEY_IN = "text-green-600 dark:text-green-400"
const MONEY_OUT = "text-red-600 dark:text-red-400"

const FILTERS = [
  { id: "all", label: "Всё" },
  { id: "driver", label: "Водитель" },
  { id: "purchase", label: "Закупки" },
  { id: "sale", label: "Продажи" },
  { id: "expense", label: "Расходы" },
] as const

type BoardTab = (typeof FILTERS)[number]["id"] | "bestellungen"

export function PrintenLedgerBoard({
  entries,
  stock,
  purchases,
  expenses,
  sales,
  netProfit,
  saleRows = [],
  spent,
  prices,
  pickup,
  editableRemainders = true,
  tab = "all",
  ordersHref = "",
  orders = null,
  photos = {},
  photoUpload = false,
  categoryEdit = false,
  categoryLines = {},
  amazonOrders = [],
  receiptVatRows = [],
  vatYear = 2026,
}: {
  entries: LedgerEntry[]
  stock: StockRow[]
  purchases: number
  expenses: number
  sales: number
  netProfit: number
  saleRows?: AmazonSaleLine[]
  spent: number
  prices: PrintenPrice[]
  pickup: PrintenPickupLine[]
  editableRemainders?: boolean
  tab?: BoardTab
  ordersHref?: string
  orders?: ReactNode
  photos?: Record<string, string>
  photoUpload?: boolean
  categoryEdit?: boolean
  categoryLines?: Record<string, Pick<AuszugLine, "private" | "investment" | "printenExpense" | "broetliExpense" | "softwareExpense" | "betriebsausgabeExpense" | "storno">>
  amazonOrders?: PrintenPeriodOrder[]
  receiptVatRows?: Array<{ date: string; category: string; gross: number }>
  vatYear?: number
}) {
  const [filter, setFilter] = useState<BoardTab>(tab)
  const active = ordersHref ? tab : filter
  const [period, setPeriod] = useState("all")
  const [openMonth, setOpenMonth] = useState<string | null>(null)
  const shown = printenPeriodSummary({
    period,
    entries,
    orders: amazonOrders,
    all: { purchases, expenses, spent, sales, netProfit },
  })
  const [viewer, setViewer] = useState<{ documents: LedgerEntry[]; index: number } | null>(null)
  const visible = entries.filter((item) => {
    if (item.kind === "sale") return false
    if (active === "all" || active === "bestellungen") return item.kind === "purchase" || item.kind === "expense"
    return item.kind === active
  })
  const visibleTotal = Math.round(visible.reduce((sum, item) => sum + item.amount, 0) * 100) / 100
  const shownStock = stock.filter((row) => !hiddenPrintenKonfekt(row.item))
  const [stockOrder, setStockOrder] = useState<string[] | null>(null)
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [orderError, setOrderError] = useState("")
  const stockList = useRef<HTMLDivElement>(null)
  const dragRef = useRef<StockDrag | null>(null)
  const pointerY = useRef(0)
  const saveChain = useRef(Promise.resolve())
  const orderedStock = sortStock(shownStock, stockOrder)
  const piecesLeft = orderedStock.reduce((sum, row) => sum + Math.max(row.left, 0), 0)
  const stockRows = groupStock(orderedStock).flatMap((group) => group.rows)
  const stockRowsRef = useRef(stockRows)

  useEffect(() => {
    if (dragRef.current) return
    stockRowsRef.current = stockRows
  }, [stockRows])

  useEffect(() => {
    return () => {
      dragRef.current?.stop()
      dragRef.current = null
    }
  }, [])

  function stockKeys(rows: StockRow[]) {
    return rows.map((row) => `${row.party}\u0000${row.item}`)
  }

  function remember(next: StockRow[]) {
    stockRowsRef.current = next
    setStockOrder(stockKeys(next))
  }

  function persistStock(next: StockRow[]) {
    const visible = stockKeys(next)
    saveChain.current = saveChain.current.then(async () => {
      const result = await savePrintenStockOrder(visible)
      setOrderError(result.ok ? "" : result.error)
    }).catch(() => {
      setOrderError("Die Reihenfolge konnte nicht gespeichert werden.")
    })
  }

  function applyStockPointer(clientY: number) {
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
    const next = placeStock(drag.origin, drag.originIndex, target)
    if (sameStock(next, stockRowsRef.current)) return
    drag.moved = true
    remember(next)
  }

  function startStockDrag(event: PointerEvent<HTMLElement>, index: number) {
    if (event.pointerType === "mouse" && event.button !== 0) return
    const root = stockList.current
    if (!root) return
    const control = event.target instanceof Element ? event.target.closest("[data-stock-control]") : null
    if (control) return
    event.preventDefault()
    dragRef.current?.stop()
    dragRef.current = null
    const list = stockRowsRef.current
    const row = list[index]
    if (!row) return
    const slots: Array<{ party: string; top: number; height: number }> = []
    for (let slotIndex = 0; slotIndex < list.length; slotIndex += 1) {
      const node = root.querySelector<HTMLElement>(`[data-stock-index="${slotIndex}"]`)
      if (!node) return
      const box = node.getBoundingClientRect()
      slots.push({ party: list[slotIndex].party, top: box.top + window.scrollY, height: Math.max(box.height, 1) })
    }
    pointerY.current = event.clientY
    const pointer = event.pointerId
    const blockScroll = (touch: TouchEvent) => {
      if (touch.cancelable) touch.preventDefault()
    }
    const onMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId !== pointer) return
      if (move.cancelable) move.preventDefault()
      pointerY.current = move.clientY
      applyStockPointer(move.clientY)
    }
    const onUp = (end: globalThis.PointerEvent) => {
      if (end.pointerId !== pointer) return
      const drag = dragRef.current
      drag?.stop()
      if (!drag) return
      const moved = drag.moved
      dragRef.current = null
      setDragKey(null)
      if (moved) persistStock(stockRowsRef.current)
    }
    const timer = window.setInterval(() => {
      const y = pointerY.current
      if (y < 72) window.scrollBy(0, -18)
      else if (y > window.innerHeight - 72) window.scrollBy(0, 18)
      else return
      applyStockPointer(y)
    }, 32)
    const stop = () => {
      window.clearInterval(timer)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
      window.removeEventListener("touchmove", blockScroll)
    }
    dragRef.current = {
      key: row.key,
      pointer,
      moved: false,
      origin: list.slice(),
      originIndex: index,
      slots,
      timer,
      stop,
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    window.addEventListener("touchmove", blockScroll, { passive: false })
    setDragKey(row.key)
  }

  function shiftStock(event: KeyboardEvent<HTMLElement>, key: string) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
    event.preventDefault()
    const list = stockRowsRef.current
    const index = list.findIndex((row) => row.key === key)
    const target = index + (event.key === "ArrowUp" ? -1 : 1)
    if (index < 0 || target < 0 || target >= list.length) return
    const next = placeStock(list, index, target)
    if (next === list) return
    remember(next)
    persistStock(next)
  }

  const side = Boolean(ordersHref)
  const tabClass = (selected: boolean) =>
    `flex h-9 items-center rounded-lg px-3 text-sm ${selected ? "bg-foreground text-background" : "bg-muted"}`
  const filters = side ? (
    <PrintenPortalNav active={active} />
  ) : (
    <div className="flex flex-wrap gap-2">
      {FILTERS.map((item) => (
        <button key={item.id} type="button" onClick={() => setFilter(item.id)} className={tabClass(active === item.id)}>
          {item.label}
        </button>
      ))}
    </div>
  )

  return (
    <div className={side ? "flex flex-col gap-4 md:flex-row md:items-start md:gap-6" : "flex flex-col gap-6"}>
      {filters}
      <div className={side ? "flex min-w-0 flex-1 flex-col gap-6" : "contents"}>
      {active === "bestellungen" ? (
        orders
      ) : (
        <>
      {active === "driver" ? <PrintenDriverList lines={pickup} /> : null}
      <PrintenPeriodChoice period={period} months={printenPeriodMonths(entries, amazonOrders)} onPeriod={setPeriod} />
      <section className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
        <p className="text-sm text-muted-foreground">Чистая прибыль</p>
        <p className={`text-xl font-semibold tabular-nums ${shown.netProfit < 0 ? MONEY_OUT : MONEY_IN}`}>
          {formatPrice(shown.netProfit)}
        </p>
      </section>
      <section className="grid gap-3 sm:grid-cols-4">
        <Summary label="Закупки" value={formatPrice(shown.purchases)} tone="out" />
        <Summary label="Расходы" value={formatPrice(shown.expenses)} tone="out" />
        <Summary label="Затраты" value={formatPrice(shown.spent)} tone="out" />
        <Summary label="Выручка" value={shown.sales > 0 ? formatPrice(shown.sales) : "пока нет"} tone="in" />
      </section>
      <section className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
        <p className="text-sm text-muted-foreground">Mehrwertsteuer по чекам Printen</p>
        <p className="text-xl font-semibold tabular-nums">{formatPrice(printenReceiptVatTotal(receiptVatRows, vatYear, period))}</p>
      </section>

      <ExpenseMonths
        entries={entries}
        openMonth={openMonth}
        onOpenMonth={setOpenMonth}
        onOpenDocument={(documents, index) => setViewer({ documents, index })}
      />
      {viewer ? (
        <DocumentStage
          documents={viewer.documents}
          index={viewer.index}
          onIndex={(index) => setViewer({ documents: viewer.documents, index })}
          onClose={() => setViewer(null)}
        />
      ) : null}

      <section className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10" data-remainders={editableRemainders ? "edit" : "view"}>
        <header className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="font-medium">Остатки</h2>
            <p className="text-sm text-muted-foreground">
              {editableRemainders
                ? "Нажмите на название и сразу впишите новое. Порядок меняется ручкой слева."
                : "Потяните название или ручку слева, чтобы изменить порядок."}
            </p>
            {editableRemainders ? (
              <p className="text-sm text-muted-foreground">Минус и плюс меняют на одну штуку. Своё число сохраняется по Enter. Удалить убирает товар из остатков и из списка заказов.</p>
            ) : null}
          </div>
          <p className="text-sm font-medium whitespace-nowrap text-green-600">{piecesLeft} шт. на остатке</p>
        </header>
        <div ref={stockList} className="flex flex-col">
          {STOCK_ORDER.map((party) => {
            const rows = stockRows.filter((row) => row.party === party)
            return (
              <Fragment key={party}>
                <h3 className="bg-card px-4 pt-3 pb-1 text-sm font-semibold">{party}</h3>
                {rows.map((row) => {
                  const index = stockRows.findIndex((item) => item.key === row.key)
                  const stripe = rows.indexOf(row) % 2 === 0
                  const shared = {
                    row,
                    stripe,
                    stockIndex: index,
                    updatedAt: photos[`${row.party}\u0000${row.item}`] ?? "",
                    photoUpload,
                    dragging: dragKey === row.key,
                    onDragStart: (event: PointerEvent<HTMLElement>) => startStockDrag(event, index),
                    onDragKey: (event: KeyboardEvent<HTMLElement>) => shiftStock(event, row.key),
                  }
                  return editableRemainders ? (
                    <RemainderRow key={row.key} {...shared} />
                  ) : (
                    <RemainderView key={row.key} {...shared} />
                  )
                })}
                <NewPrintenProduct party={party} />
              </Fragment>
            )
          })}
        </div>
        {orderError ? <p className="px-4 py-3 text-sm text-destructive">{orderError}</p> : null}
      </section>

      <section className="flex flex-col gap-3">
        {active === "purchase" ? (
          <PurchaseTable entries={entries.filter((item) => item.kind === "purchase")} />
        ) : active === "sale" ? (
          <AmazonSaleTable rows={saleRows} />
        ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <details>
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Позиции</summary>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Когда</th>
                    <th className="px-4 py-2 font-medium">Что</th>
                    <th className="px-4 py-2 font-medium">Товар</th>
                    <th className="px-4 py-2 text-right font-medium">Шт.</th>
                    <th className="px-4 py-2 text-right font-medium">Цена</th>
                    <th className="px-4 py-2 text-right font-medium">Сумма</th>
                    {categoryEdit ? <th className="px-4 py-2 font-medium">Категория</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => (
                    <tr key={item.id} className="border-t">
                      <td className="px-4 py-2 whitespace-nowrap">{item.label}</td>
                      <td className="px-4 py-2">
                        {kindLabel(item.kind)} · {item.party}
                      </td>
                      <td className="px-4 py-2">{item.item}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{item.quantity ?? "—"}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{item.unitPrice == null ? "—" : formatPrice(item.unitPrice)}</td>
                      <td className={`px-4 py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(item.amount)}</td>
                      {categoryEdit ? (
                        <td className="px-4 py-2">
                          {categoryLines[item.id] ? <AuszugCategorySelect id={item.id} line={categoryLines[item.id]} /> : null}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <div className="flex items-center justify-between border-t px-4 py-2 font-medium">
            <span>Итого</span>
            <span className={`tabular-nums ${MONEY_OUT}`}>{formatPrice(visibleTotal)}</span>
          </div>
        </div>
        )}
      </section>

      <details className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
        <summary className="cursor-pointer font-medium">Прайс Heidbüchel</summary>
        <p className="mt-2 text-sm text-muted-foreground">
          Колонка кг и колонка 200 г. У штучных товаров во второй колонке цена за штуку.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-2 font-medium">Товар</th>
                <th className="py-2 text-right font-medium">€/кг</th>
                <th className="py-2 text-right font-medium">€/200 г или штука</th>
              </tr>
            </thead>
            <tbody>
              {prices.map((price) => (
                <tr key={price.item} className="border-t">
                  <td className="py-2 pr-3">{price.item}</td>
                  <td className="py-2 text-right tabular-nums">{price.perKg == null ? "—" : formatPrice(price.perKg)}</td>
                  <td className="py-2 text-right tabular-nums">{price.perBag == null ? "—" : formatPrice(price.perBag)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </details>
        </>
      )}
      </div>
    </div>
  )
}

type StockDrag = {
  key: string
  pointer: number
  moved: boolean
  origin: StockRow[]
  originIndex: number
  slots: Array<{ party: string; top: number; height: number }>
  timer: number
  stop: () => void
}

function sortStock(items: StockRow[], order: string[] | null) {
  if (!order) return items
  const rank = new Map(order.map((key, index) => [key, index]))
  const parties: string[] = []
  const groups = new Map<string, StockRow[]>()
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
      const leftRank = rank.get(`${left.party}\u0000${left.item}`)
      const rightRank = rank.get(`${right.party}\u0000${right.item}`)
      if (leftRank == null && rightRank == null) return 0
      if (leftRank == null) return 1
      if (rightRank == null) return -1
      return leftRank - rightRank
    }),
  )
}

function placeStock(list: StockRow[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return list
  if (list[from]?.party !== list[to]?.party) return list
  const next = list.slice()
  const [row] = next.splice(from, 1)
  next.splice(to, 0, row)
  return next
}

function sameStock(left: StockRow[], right: StockRow[]) {
  return left.length === right.length && left.every((row, index) => row.key === right[index]?.key)
}

function NewPrintenProduct({ party }: { party: string }) {
  const router = useRouter()
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  async function create() {
    const next = name.trim().replace(/\s+/g, " ")
    if (!next || pending) return
    setPending(true)
    const result = await createPrintenProduct(party, next)
    setPending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setName("")
    setError("")
    router.refresh()
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2 border-t px-3 py-2"
      onSubmit={(event) => {
        event.preventDefault()
        void create()
      }}
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Новый товар"
        aria-label={`Новый товар, ${party}`}
        maxLength={160}
        className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm"
      />
      <Button type="submit" variant="outline" className="h-9" disabled={pending || !name.trim()}>
        {pending ? "…" : "Создать"}
      </Button>
      {error ? <p className="w-full text-sm text-destructive">{error}</p> : null}
    </form>
  )
}

function StockName({ party, item }: { party: string; item: string }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(item)
  const [shown, setShown] = useState(item)
  const [seen, setSeen] = useState(item)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const skip = useRef(false)
  const focused = useRef(false)
  const savingRef = useRef(false)
  if (item !== seen && !editing) {
    setSeen(item)
    setShown(item)
    setDraft(item)
  }

  async function commit(value: string) {
    if (savingRef.current) return
    const next = value.trim().replace(/\s+/g, " ")
    if (!next || next === shown) {
      setDraft(shown)
      setEditing(false)
      return
    }
    savingRef.current = true
    setSaving(true)
    const result = await renamePrintenStockName(party, shown, next)
    savingRef.current = false
    setSaving(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError("")
    setShown(next)
    setEditing(false)
  }

  if (!editing) {
    return (
      <button
        type="button"
        data-stock-control
        className="min-w-0 flex-1 truncate text-left"
        onClick={() => {
          focused.current = false
          setDraft(shown)
          setError("")
          setEditing(true)
        }}
      >
        {shown}
      </button>
    )
  }

  return (
    <div data-stock-control className="min-w-0 flex-1">
      <input
        ref={(node) => {
          if (!node || focused.current) return
          focused.current = true
          node.focus()
          node.select()
        }}
        value={draft}
        readOnly={saving}
        aria-label={`Название ${shown}`}
        className="h-9 w-full rounded-lg border bg-background px-2 text-base"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            skip.current = true
            setDraft(shown)
            setError("")
            setEditing(false)
          }
          if (event.key === "Enter") {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
        onBlur={() => {
          if (skip.current) {
            skip.current = false
            return
          }
          void commit(draft)
        }}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

function StockGrip({
  item,
  onDragStart,
  onDragKey,
}: {
  item: string
  onDragStart: (event: PointerEvent<HTMLElement>) => void
  onDragKey: (event: KeyboardEvent<HTMLElement>) => void
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${item} nach oben oder unten ziehen`}
      className="flex h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center text-foreground select-none active:cursor-grabbing"
      onPointerDown={onDragStart}
      onKeyDown={onDragKey}
    >
      <GripIcon />
    </div>
  )
}

function GripIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
      <path fill="currentColor" d="M7 4h2v2H7zm4 0h2v2h-2zM7 9h2v2H7zm4 0h2v2h-2zM7 14h2v2H7zm4 0h2v2h-2z" />
    </svg>
  )
}

const STOCK_ORDER = ["Heidbüchel", "Kockartz", "Moss"]

function groupStock(stock: StockRow[]) {
  return STOCK_ORDER.flatMap((party) => {
    const rows = stock.filter((row) => row.party === party)
    return rows.length > 0 ? [{ party, rows }] : []
  })
}

function remainderBand(stripe: boolean) {
  return stripe ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-950"
}

function RemainderView({
  row,
  stripe,
  stockIndex,
  updatedAt,
  photoUpload,
  dragging,
  onDragStart,
  onDragKey,
}: {
  row: StockRow
  stripe: boolean
  stockIndex: number
  updatedAt: string
  photoUpload: boolean
  dragging: boolean
  onDragStart: (event: PointerEvent<HTMLElement>) => void
  onDragKey: (event: KeyboardEvent<HTMLElement>) => void
}) {
  return (
    <div data-stock-index={stockIndex} className={`flex items-center gap-2 px-3 py-2 ${remainderBand(stripe)} ${dragging ? "relative z-20 shadow-md" : ""}`}>
      <StockGrip item={row.item} onDragStart={onDragStart} onDragKey={onDragKey} />
      <div data-stock-control>
        <PrintenItemPhoto party={row.party} item={row.item} updatedAt={updatedAt} canUpload={photoUpload} />
      </div>
      <span className="min-w-0 flex-1 cursor-grab touch-none select-none" onPointerDown={onDragStart}>
        {row.item}
      </span>
      <span className={`text-sm tabular-nums ${row.left < 0 ? "text-destructive" : ""}`}>{row.left === 0 ? "" : row.left}</span>
    </div>
  )
}

function RemainderRow({
  row,
  stripe,
  stockIndex,
  updatedAt,
  photoUpload,
  dragging,
  onDragStart,
  onDragKey,
}: {
  row: StockRow
  stripe: boolean
  stockIndex: number
  updatedAt: string
  photoUpload: boolean
  dragging: boolean
  onDragStart: (event: PointerEvent<HTMLElement>) => void
  onDragKey: (event: KeyboardEvent<HTMLElement>) => void
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingRef = useRef(false)
  const [count, setCount] = useState(Math.max(0, row.left))
  const [seenLeft, setSeenLeft] = useState(row.left)
  const [pending, setPending] = useState(false)
  if (row.left !== seenLeft) {
    setSeenLeft(row.left)
    setCount(Math.max(0, row.left))
  }

  function fieldValue() {
    const raw = inputRef.current?.value.replace(/\D/g, "") ?? ""
    return raw === "" ? 0 : Number(raw)
  }

  function save(next = fieldValue()) {
    const input = inputRef.current
    const form = formRef.current
    if (!input || !form || pendingRef.current) return
    const value = Math.max(0, Math.min(9999, next))
    input.value = String(value)
    setCount(value)
    pendingRef.current = true
    form.requestSubmit()
  }

  return (
    <div data-stock-index={stockIndex} className={`flex items-center gap-2 px-3 py-2 ${remainderBand(stripe)} ${dragging ? "relative z-20 shadow-md" : ""}`}>
      <StockGrip item={row.item} onDragStart={onDragStart} onDragKey={onDragKey} />
      <div data-stock-control>
        <PrintenItemPhoto party={row.party} item={row.item} updatedAt={updatedAt} canUpload={photoUpload} />
      </div>
      <StockName party={row.party} item={row.item} />
      <form
        data-stock-control
        ref={formRef}
        action={async (formData) => {
          const raw = String(formData.get("left") ?? "").replace(/\D/g, "").slice(0, 4)
          formData.set("left", raw === "" ? "0" : raw)
          setPending(true)
          try {
            await setLedgerRemainder(formData)
          } finally {
            pendingRef.current = false
            setPending(false)
          }
        }}
        className="flex items-center gap-1"
      >
        <input type="hidden" name="party" value={row.party} />
        <input type="hidden" name="item" value={row.item} />
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={`Минус одна штука, ${row.item}`}
          disabled={pending || count <= 0}
          onClick={() => save(fieldValue() - 1)}
        >
          −
        </Button>
        <input
          key={row.left}
          ref={inputRef}
          name="left"
          defaultValue={String(Math.max(0, row.left))}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "").slice(0, 4)
            event.target.value = digits
            setCount(digits === "" ? 0 : Number(digits))
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            save()
          }}
          inputMode="numeric"
          enterKeyHint="done"
          aria-label={`Остаток ${row.item}`}
          className="h-7 w-14 rounded-lg border bg-background text-center text-sm tabular-nums"
        />
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={`Плюс одна штука, ${row.item}`}
          disabled={pending || count >= 9999}
          onClick={() => save(fieldValue() + 1)}
        >
          +
        </Button>
      </form>
      <DeletePrintenProduct party={row.party} item={row.item} />
    </div>
  )
}

function DeletePrintenProduct({ party, item }: { party: string; item: string }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function remove() {
    if (pending) return
    if (!window.confirm(`Убрать «${item}» из остатков и заказов?`)) return
    setPending(true)
    const result = await deletePrintenProduct(party, item)
    setPending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError("")
    router.refresh()
  }

  return (
    <div className="flex flex-col items-end">
      <Button type="button" size="sm" variant="destructive" disabled={pending} aria-label={`Удалить ${item}`} onClick={() => void remove()}>
        {pending ? "…" : "Удалить"}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

function PurchaseTable({ entries }: { entries: LedgerEntry[] }) {
  const rows = entries.slice().sort((left, right) => right.sort.localeCompare(left.sort) || left.item.localeCompare(right.item, "de"))
  const total = Math.round(rows.reduce((sum, item) => sum + item.amount, 0) * 100) / 100
  if (rows.length === 0) {
    return <p className="rounded-xl bg-card px-4 py-6 text-sm text-muted-foreground ring-1 ring-foreground/10">Закупок пока нет.</p>
  }
  return (
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">Когда</th>
            <th className="px-4 py-2 font-medium">Пекарня</th>
            <th className="px-4 py-2 font-medium">Товар</th>
            <th className="px-4 py-2 text-right font-medium">Шт.</th>
            <th className="px-4 py-2 text-right font-medium">Цена</th>
            <th className="px-4 py-2 text-right font-medium">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => (
            <tr key={item.id} className="border-t">
              <td className="px-4 py-2 whitespace-nowrap">{item.label}</td>
              <td className="px-4 py-2">{item.party}</td>
              <td className="px-4 py-2">{item.item}</td>
              <td className="px-4 py-2 text-right tabular-nums">{item.quantity ?? "—"}</td>
              <td className="px-4 py-2 text-right tabular-nums">{item.unitPrice == null ? "—" : formatPrice(item.unitPrice)}</td>
              <td className={`px-4 py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(item.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-medium">
            <td className="px-4 py-2" colSpan={5}>Итого</td>
            <td className={`px-4 py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function Summary({ label, value, tone }: { label: string; value: string; tone: "in" | "out" }) {
  return (
    <article className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${tone === "in" ? MONEY_IN : MONEY_OUT}`}>{value}</p>
    </article>
  )
}

function ExpenseMonths({
  entries,
  openMonth,
  onOpenMonth,
  onOpenDocument,
}: {
  entries: LedgerEntry[]
  openMonth: string | null
  onOpenMonth: (month: string | null) => void
  onOpenDocument: (documents: LedgerEntry[], index: number) => void
}) {
  const grouped = new Map<string, LedgerEntry[]>()
  for (const item of entries) {
    if (item.kind !== "expense" || !/^\d{4}-\d{2}-\d{2}$/.test(item.sort)) continue
    const month = item.sort.slice(0, 7)
    grouped.set(month, [...(grouped.get(month) ?? []), item])
  }
  const rows = [...grouped.entries()].sort((left, right) => right[0].localeCompare(left[0]))
  if (rows.length === 0) return null
  return (
    <section className="rounded-xl bg-card ring-1 ring-foreground/10">
      <header className="px-4 py-3">
        <h2 className="font-medium">Расходы по месяцам</h2>
        <p className="text-sm text-muted-foreground">Нажмите месяц. Документы листаются каруселью, центральный открывается крупно.</p>
      </header>
      <div>
        {rows.map(([month, documents]) => {
          const amount = documents.reduce((sum, item) => sum + item.amount, 0)
          const open = openMonth === month
          const ordered = documents
            .slice()
            .sort((left, right) => right.sort.localeCompare(left.sort) || left.item.localeCompare(right.item, "ru"))
          return (
            <Fragment key={month}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => onOpenMonth(open ? null : month)}
                className="flex w-full items-center justify-between gap-3 border-t px-4 py-2 text-left text-sm"
              >
                <span className="capitalize">{monthTitle(month)}</span>
                <span className={`tabular-nums ${MONEY_OUT}`}>{formatPrice(Math.round(amount * 100) / 100)}</span>
              </button>
              {open ? (
                <DocumentCarousel documents={ordered} onOpen={(index) => onOpenDocument(ordered, index)} />
              ) : null}
            </Fragment>
          )
        })}
      </div>
    </section>
  )
}

function AmazonSaleTable({ rows }: { rows: AmazonSaleLine[] }) {
  if (rows.length === 0) {
    return (
      <p className="rounded-xl bg-card px-4 py-6 text-sm text-muted-foreground ring-1 ring-foreground/10">
        В сохранённых PDF Amazon нет строк с суммой.
      </p>
    )
  }
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Дата</th>
              <th className="px-4 py-2 font-medium">Пекарня</th>
              <th className="px-4 py-2 font-medium">Товар</th>
              <th className="px-4 py-2 text-right font-medium">Шт.</th>
              <th className="px-4 py-2 text-right font-medium">Цена</th>
              <th className="px-4 py-2 text-right font-medium">Сумма</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="px-4 py-2 whitespace-nowrap">{row.label}</td>
                <td className="px-4 py-2">{row.party}</td>
                <td className="px-4 py-2">{row.item}</td>
                <td className="px-4 py-2 text-right tabular-nums">{row.quantity}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatPrice(row.unitPrice)}</td>
                <td className={`px-4 py-2 text-right tabular-nums ${MONEY_IN}`}>{formatPrice(row.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function monthTitle(month: string) {
  const monthNumber = Number(month.split("-")[1])
  return new Intl.DateTimeFormat("ru-RU", { month: "long", timeZone: "Europe/Berlin" }).format(
    new Date(Date.UTC(2026, monthNumber - 1, 1, 12)),
  )
}

function kindLabel(kind: LedgerKind) {
  if (kind === "purchase") return "Закупка"
  if (kind === "sale") return "Продажа"
  if (kind === "count") return "Остаток"
  return "Расход"
}
