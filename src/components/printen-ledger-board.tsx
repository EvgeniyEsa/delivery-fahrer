"use client"

import { useState } from "react"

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
  const visible = entries.filter((item) => filter === "all" || item.kind === filter)
  const piecesLeft = stock.reduce((sum, row) => sum + Math.max(row.left, 0), 0)

  return (
    <div className="flex flex-col gap-6">
      <section className="grid gap-3 sm:grid-cols-4">
        <Summary label="Закупки" value={formatPrice(purchases)} />
        <Summary label="Расходы" value={formatPrice(expenses)} />
        <Summary label="Затраты" value={formatPrice(spent)} />
        <Summary label="Выручка" value={sales > 0 ? formatPrice(sales) : "пока нет"} />
      </section>

      <ExpenseMonths entries={entries} />

      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <header className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="font-medium">Остатки</h2>
            <p className="text-sm text-muted-foreground">Bearbeiten пишет, сколько штук ещё лежит.</p>
          </div>
          <p className="text-sm font-medium whitespace-nowrap">{piecesLeft} шт. на остатке</p>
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

function ExpenseMonths({ entries }: { entries: LedgerEntry[] }) {
  const totals = new Map<string, number>()
  for (const item of entries) {
    if (item.kind !== "expense" || !/^\d{4}-\d{2}-\d{2}$/.test(item.sort)) continue
    const month = item.sort.slice(0, 7)
    totals.set(month, Math.round(((totals.get(month) ?? 0) + item.amount) * 100) / 100)
  }
  const rows = [...totals.entries()].sort((left, right) => right[0].localeCompare(left[0]))
  if (rows.length === 0) return null
  return (
    <section className="rounded-xl bg-card ring-1 ring-foreground/10">
      <header className="px-4 py-3">
        <h2 className="font-medium">Расходы по месяцам</h2>
        <p className="text-sm text-muted-foreground">Месяц берётся из даты оплаты. Сумма месяца — всё, что оплачено в нём.</p>
      </header>
      <table className="w-full text-left text-sm">
        <tbody>
          {rows.map(([month, amount]) => (
            <tr key={month} className="border-t">
              <td className="px-4 py-2 capitalize">{monthTitle(month)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatPrice(amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function monthTitle(month: string) {
  const [year, monthNumber] = month.split("-").map(Number)
  return new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "Europe/Berlin" }).format(
    new Date(Date.UTC(year, monthNumber - 1, 1, 12)),
  )
}

function kindLabel(kind: LedgerKind) {
  if (kind === "purchase") return "Закупка"
  if (kind === "sale") return "Продажа"
  return "Расход"
}
