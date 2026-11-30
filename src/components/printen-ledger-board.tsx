"use client"

import { Fragment, useState } from "react"

import { setLedgerRemainder } from "@/app/(dashboard)/ledger/actions"
import { Button } from "@/components/ui/button"
import { type LedgerEntry, type LedgerKind, type StockRow } from "@/lib/printen-ledger-types"
import type { PrintenPrice } from "@/lib/printen-prices"
import { formatPrice } from "@/lib/product-types"

const FILTERS = [
  { id: "all", label: "Всё" },
  { id: "purchase", label: "Закупки" },
  { id: "sale", label: "Продажи" },
  { id: "expense", label: "Расходы" },
] as const

export function PrintenLedgerBoard({
  entries,
  stock,
  purchases,
  expenses,
  sales,
  spent,
  prices,
}: {
  entries: LedgerEntry[]
  stock: StockRow[]
  purchases: number
  expenses: number
  sales: number
  spent: number
  prices: PrintenPrice[]
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all")
  const [openMonth, setOpenMonth] = useState<string | null>(null)
  const [openDocument, setOpenDocument] = useState<LedgerEntry | null>(null)
  const visible = entries.filter(
    (item) => item.kind !== "sale" && item.kind !== "purchase" && (filter === "all" || item.kind === filter),
  )
  const piecesLeft = stock.reduce((sum, row) => sum + Math.max(row.left, 0), 0)

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
        <p className="text-sm text-muted-foreground">Продажи Amazon</p>
        <p className="text-xl font-semibold tabular-nums">{formatPrice(0)}</p>
      </section>
      <section className="grid gap-3 sm:grid-cols-4">
        <Summary label="Закупки" value={formatPrice(purchases)} />
        <Summary label="Расходы" value={formatPrice(expenses)} />
        <Summary label="Затраты" value={formatPrice(spent)} />
        <Summary label="Выручка" value={sales > 0 ? formatPrice(sales) : "пока нет"} />
      </section>

      <ExpenseMonths entries={entries} openMonth={openMonth} onOpenMonth={setOpenMonth} onOpenDocument={setOpenDocument} />
      {openDocument ? <DocumentView entry={openDocument} onClose={() => setOpenDocument(null)} /> : null}

      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <header className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="font-medium">Остатки</h2>
            <p className="text-sm text-muted-foreground">Bearbeiten пишет, сколько штук ещё лежит.</p>
          </div>
          <p className="text-sm font-medium whitespace-nowrap text-green-600">{piecesLeft} шт. на остатке</p>
        </header>
        <div className="flex flex-col pb-2">
          {groupStock(stock).map((group) => (
            <div key={group.party}>
              <h3 className="px-4 pt-3 pb-1 text-sm font-semibold">{group.party}</h3>
              {group.rows.map((row) => (
                <RemainderRow key={row.key} row={row} />
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`h-9 rounded-lg px-3 text-sm ${filter === item.id ? "bg-foreground text-background" : "bg-muted"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {filter === "sale" || filter === "purchase" ? (
          <div className="min-h-64 rounded-xl bg-card ring-1 ring-foreground/10" />
        ) : (
        <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Когда</th>
                <th className="px-4 py-2 font-medium">Что</th>
                <th className="px-4 py-2 font-medium">Товар</th>
                <th className="px-4 py-2 text-right font-medium">Шт.</th>
                <th className="px-4 py-2 text-right font-medium">Сумма</th>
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
                  <td className="px-4 py-2 text-right tabular-nums">{formatPrice(item.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
    </div>
  )
}

const STOCK_ORDER = ["Heidbüchel", "Kockartz", "Moss"]

function groupStock(stock: StockRow[]) {
  return STOCK_ORDER.flatMap((party) => {
    const rows = stock.filter((row) => row.party === party)
    return rows.length > 0 ? [{ party, rows }] : []
  })
}

function RemainderRow({ row }: { row: StockRow }) {
  const [editing, setEditing] = useState(false)
  const [left, setLeft] = useState(row.left === 0 ? "" : String(row.left))

  return (
    <div className="flex items-center gap-3 border-t px-4 py-2">
      <span className="min-w-0 flex-1">{row.item}</span>
      {editing ? (
        <form action={setLedgerRemainder} onSubmit={() => setEditing(false)} className="flex items-center gap-2">
          <input type="hidden" name="party" value={row.party} />
          <input type="hidden" name="item" value={row.item} />
          <input
            name="left"
            value={left}
            onChange={(event) => setLeft(event.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            aria-label={`Остаток ${row.item}`}
            className="h-9 w-16 rounded-lg border bg-background text-center tabular-nums"
          />
          <Button type="submit" size="sm">
            OK
          </Button>
        </form>
      ) : (
        <>
          <span className={`w-10 text-right font-medium tabular-nums ${row.left < 0 ? "text-destructive" : ""}`}>
            {row.left === 0 ? "" : row.left}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setLeft(row.left === 0 ? "" : String(row.left))
              setEditing(true)
            }}
          >
            Bearbeiten
          </Button>
        </>
      )}
    </div>
  )
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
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
  onOpenDocument: (entry: LedgerEntry) => void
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
        <p className="text-sm text-muted-foreground">Нажмите месяц, чтобы открыть документы. Нажмите документ, чтобы посмотреть его.</p>
      </header>
      <div>
        {rows.map(([month, documents]) => {
          const amount = documents.reduce((sum, item) => sum + item.amount, 0)
          const open = openMonth === month
          return (
            <Fragment key={month}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => onOpenMonth(open ? null : month)}
                className="flex w-full items-center justify-between gap-3 border-t px-4 py-2 text-left text-sm"
              >
                <span className="capitalize">{monthTitle(month)}</span>
                <span className="tabular-nums">{formatPrice(Math.round(amount * 100) / 100)}</span>
              </button>
              {open ? (
                <ul className="border-t bg-muted/40">
                  {documents
                    .slice()
                    .sort((left, right) => right.sort.localeCompare(left.sort) || left.item.localeCompare(right.item, "ru"))
                    .map((item) => (
                      <li key={item.id} className="border-t first:border-t-0">
                        <button type="button" onClick={() => onOpenDocument(item)} className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm">
                          <span>
                            {item.label} · {item.party} · {item.item}
                          </span>
                          <span className="shrink-0 tabular-nums">{formatPrice(item.amount)}</span>
                        </button>
                      </li>
                    ))}
                </ul>
              ) : null}
            </Fragment>
          )
        })}
      </div>
    </section>
  )
}

function DocumentView({ entry, onClose }: { entry: LedgerEntry; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={entry.item}
        className="flex h-[min(90vh,900px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-card shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
          <div>
            <p className="font-medium">{entry.item}</p>
            <p className="text-sm text-muted-foreground">
              {entry.label} · {entry.party} · {formatPrice(entry.amount)}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-sm text-muted-foreground">
            Закрыть
          </button>
        </header>
        {entry.documentId ? (
          <iframe title={entry.item} src={`/printen-document?id=${entry.documentId}`} className="min-h-0 flex-1 bg-white" />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
            Файл этого документа в систему не загружался. В учёте есть только запись: {entry.item}, {formatPrice(entry.amount)}.
          </div>
        )}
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
  return "Расход"
}
