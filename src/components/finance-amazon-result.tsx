import type { ReactNode } from "react"

import type { FinanceAmazonResult } from "@/lib/finance-amazon"
import type { FinanceColumnId } from "@/lib/finance-expand"
import { formatPrice } from "@/lib/product-types"

const SCOPE_NOTE: Record<FinanceColumnId, string> = {
  lieferung: "Раскрыт Brötli: доход и расход только этой колонки.",
  garten: "Раскрыт Gartenarbeit: доход и расход только этой колонки.",
  printen: "Раскрыт Brötli Printen: заказы Amazon минус расходы Printen.",
}

const MONEY_IN = "text-green-600 dark:text-green-400"
const MONEY_OUT = "text-red-600 dark:text-red-400"

function incomeLabel(scope: FinanceColumnId | null) {
  if (scope === "lieferung") return "Brötli Einnahmen"
  if (scope === "garten") return "Gartenarbeit Einnahmen"
  if (scope == null) return "Evgeniys Einnahmen"
  return "Заказы Amazon"
}

export function FinanceAmazonResult({
  year,
  periodLabel,
  result,
  error,
  cacheNote,
  scope = null,
  balance = null,
  tax = null,
  net,
}: {
  year: number
  periodLabel?: string
  result: FinanceAmazonResult
  error?: string
  cacheNote?: string
  scope?: FinanceColumnId | null
  balance?: ReactNode
  tax?: ReactNode
  net?: number
}) {
  const total = net ?? result.result
  return (
    <section className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10" data-finance-scope={scope ?? "all"}>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Доход минус расход</h2>
        <p className="text-sm text-muted-foreground">
          {scope ? SCOPE_NOTE[scope] : `Evgeniys Einnahmen за ${periodLabel ?? year} минус расходы Finanzbericht за тот же период.`}
        </p>
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {cacheNote ? <p className="text-sm text-amber-800">{cacheNote}</p> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Figure label={incomeLabel(scope)} value={result.income} tone="in" note={scope === "printen" ? `${result.orderCount} заказов` : undefined} />
        <Figure label="Расходы Finanzbericht" value={result.expenses} tone="out" />
        <Figure label={scope == null || scope === "garten" ? "после налога" : "Итого"} value={total} tone={total < 0 ? "out" : "in"} />
      </div>
      {balance}
      <div className="overflow-x-auto">
        <table className="summary-zebra w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 font-medium">Колонка</th>
              <th className="py-2 text-right font-medium">Расход</th>
            </tr>
          </thead>
          <tbody>
            {scope == null || scope === "lieferung" ? (
              <tr className="border-t">
                <td className="py-2 pr-3">Brötli</td>
                <td className={`py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(result.columns.lieferung)}</td>
              </tr>
            ) : null}
            {scope == null || scope === "garten" ? (
              <tr className="border-t">
                <td className="py-2 pr-3">Gartenarbeit</td>
                <td className={`py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(result.columns.garten)}</td>
              </tr>
            ) : null}
            {scope == null || scope === "printen" ? (
              <tr className="border-t">
                <td className="py-2 pr-3">Brötli Printen</td>
                <td className={`py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(result.columns.printen)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {tax}
    </section>
  )
}

function Figure({
  label,
  value,
  tone,
  note,
}: {
  label: string
  value: number
  tone: "in" | "out"
  note?: string
}) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold tabular-nums ${tone === "in" ? MONEY_IN : MONEY_OUT}`}>{formatPrice(value)}</p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  )
}
