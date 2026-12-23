import { auszugMonthLabel } from "@/lib/finance-documents"
import type { FinanceAmazonResult } from "@/lib/finance-amazon"
import { formatPrice } from "@/lib/product-types"

const MONEY_IN = "text-green-600 dark:text-green-400"
const MONEY_OUT = "text-red-600 dark:text-red-400"

export function FinanceAmazonResult({
  year,
  result,
  error,
}: {
  year: number
  result: FinanceAmazonResult
  error?: string
}) {
  return (
    <section className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Доход минус расход</h2>
        <p className="text-sm text-muted-foreground">Заказы Amazon за {year} минус расходы Finanzbericht за тот же год.</p>
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Figure label="Заказы Amazon" value={result.income} tone="in" note={`${result.orderCount} заказов`} />
        <Figure label="Расходы Finanzbericht" value={result.expenses} tone="out" />
        <Figure label="Итого" value={result.result} tone={result.result < 0 ? "out" : "in"} />
      </div>
      <div className="overflow-x-auto">
        <table className="summary-zebra w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 font-medium">Колонка</th>
              <th className="py-2 text-right font-medium">Расход</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t">
              <td className="py-2 pr-3">Brötli</td>
              <td className={`py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(result.columns.lieferung)}</td>
            </tr>
            <tr className="border-t">
              <td className="py-2 pr-3">Gartenarbeit</td>
              <td className={`py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(result.columns.garten)}</td>
            </tr>
            <tr className="border-t">
              <td className="py-2 pr-3">Brötli Printen</td>
              <td className={`py-2 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(result.columns.printen)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {result.months.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="summary-zebra w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">Месяц</th>
                <th className="py-2 pr-3 text-right font-medium">Заказы Amazon</th>
                <th className="py-2 pr-3 text-right font-medium">Расходы</th>
                <th className="py-2 text-right font-medium">Итого</th>
              </tr>
            </thead>
            <tbody>
              {result.months.map((month) => (
                <tr key={month.month} className="border-t">
                  <td className="py-2 pr-3">{auszugMonthLabel(month.month)}</td>
                  <td className={`py-2 pr-3 text-right tabular-nums ${MONEY_IN}`}>{formatPrice(month.income)}</td>
                  <td className={`py-2 pr-3 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(month.expenses)}</td>
                  <td className={`py-2 text-right tabular-nums ${month.result < 0 ? MONEY_OUT : MONEY_IN}`}>{formatPrice(month.result)}</td>
                </tr>
              ))}
              <tr className="border-t font-medium">
                <td className="py-2 pr-3">Итого {year}</td>
                <td className={`py-2 pr-3 text-right tabular-nums ${MONEY_IN}`}>{formatPrice(result.income)}</td>
                <td className={`py-2 pr-3 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(result.expenses)}</td>
                <td className={`py-2 text-right tabular-nums ${result.result < 0 ? MONEY_OUT : MONEY_IN}`}>{formatPrice(result.result)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}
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
