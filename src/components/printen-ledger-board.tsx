"use client"

import { useActionState, useMemo, useState } from "react"

import { deleteLedgerEntry, saveLedgerEntry, setLedgerRemainder, type LedgerFormState } from "@/app/(dashboard)/ledger/actions"
import { Button } from "@/components/ui/button"
import { EXPENSE_PARTIES, LEDGER_PARTIES, type LedgerEntry, type LedgerKind, type StockRow } from "@/lib/printen-ledger-types"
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
  canDelete = true,
}: {
  entries: LedgerEntry[]
  stock: StockRow[]
  purchases: number
  expenses: number
  sales: number
  spent: number
  prices: PrintenPrice[]
  canDelete?: boolean
}) {
  const [kind, setKind] = useState<LedgerKind>("sale")
  const [party, setParty] = useState<string>("Heidbüchel")
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all")
  const [state, action, pending] = useActionState(saveLedgerEntry, null)
  const parties = kind === "expense" ? EXPENSE_PARTIES : LEDGER_PARTIES
  const knownItems = useMemo(
    () =>
      [...new Set(entries.filter((item) => item.party === party && item.kind === "purchase").map((item) => item.item))].sort(
        (left, right) => left.localeCompare(right, "de"),
      ),
    [entries, party],
  )
  const visible = entries.filter((item) => filter === "all" || item.kind === filter)
  const piecesLeft = stock.reduce((sum, row) => sum + Math.max(row.left, 0), 0)

  function chooseKind(next: LedgerKind) {
    setKind(next)
    setParty(next === "expense" ? EXPENSE_PARTIES[0] : LEDGER_PARTIES[0])
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="grid gap-3 sm:grid-cols-4">
        <Summary label="Закупки" value={formatPrice(purchases)} />
        <Summary label="Расходы" value={formatPrice(expenses)} />
        <Summary label="Затраты" value={formatPrice(spent)} />
        <Summary label="Выручка" value={sales > 0 ? formatPrice(sales) : "пока нет"} hint={`${piecesLeft} шт. на остатке`} />
      </section>

      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <header className="px-4 py-3">
          <h2 className="font-medium">Остатки</h2>
          <p className="text-sm text-muted-foreground">Bearbeiten пишет, сколько штук ещё лежит.</p>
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

      <form action={action} className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:grid-cols-6">
        <label className="flex flex-col gap-1 text-sm sm:col-span-1">
          Запись
          <select
            name="kind"
            value={kind}
            onChange={(event) => chooseKind(event.target.value as LedgerKind)}
            className="h-10 rounded-lg border bg-background px-2"
          >
            <option value="sale">Продажа</option>
            <option value="purchase">Закупка</option>
            <option value="expense">Расход</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Дата
          <input name="date" type="date" required className="h-10 rounded-lg border bg-background px-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {kind === "expense" ? "Статья" : "Пекарня"}
          <select
            name="party"
            value={(parties as readonly string[]).includes(party) ? party : parties[0]}
            onChange={(event) => setParty(event.target.value)}
            className="h-10 rounded-lg border bg-background px-2"
          >
            {parties.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          Товар
          <input
            name="item"
            required
            list="ledger-items"
            placeholder={kind === "expense" ? "Что оплатили" : "Что пришло или ушло"}
            className="h-10 rounded-lg border bg-background px-2"
          />
          <datalist id="ledger-items">
            {knownItems.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Штук
          <input name="quantity" inputMode="numeric" className="h-10 rounded-lg border bg-background px-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          Сумма, €
          <input name="amount" required inputMode="decimal" placeholder="0,00" className="h-10 rounded-lg border bg-background px-2" />
        </label>
        <div className="flex items-end sm:col-span-2">
          <Button type="submit" className="h-10" disabled={pending}>
            {pending ? "Сохраняю…" : "Записать"}
          </Button>
        </div>
        <FormNotice state={state} />
      </form>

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
                {canDelete ? <th className="px-4 py-2" /> : null}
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
                  {canDelete ? (
                    <td className="px-4 py-2 text-right">
                      <form action={deleteLedgerEntry}>
                        <input type="hidden" name="id" value={item.id} />
                        <button type="submit" className="text-muted-foreground underline-offset-2 hover:underline">
                          Удалить
                        </button>
                      </form>
                    </td>
                  ) : null}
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
  const [left, setLeft] = useState(String(row.left))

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
            {row.left}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setLeft(String(row.left))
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

function Summary({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <article className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </article>
  )
}

function FormNotice({ state }: { state: LedgerFormState }) {
  if (!state) return null
  if (state.ok) return <p className="text-sm text-green-700 sm:col-span-6">Записано. Остаток пересчитан.</p>
  return <p className="text-sm text-destructive sm:col-span-6">{state.error}</p>
}

function kindLabel(kind: LedgerKind) {
  if (kind === "purchase") return "Закупка"
  if (kind === "sale") return "Продажа"
  return "Расход"
}
