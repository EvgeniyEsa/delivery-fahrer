import { auszugMonthLabel } from "@/lib/finance-documents"
import type { CombinedTaxMonth } from "@/lib/combined-tax"
import { formatPrice } from "@/lib/product-types"

const MONEY_IN = "text-green-600 dark:text-green-400"
const MONEY_OUT = "text-red-600 dark:text-red-400"

export function FinanceCombinedTax({ year, periodLabel, rows }: { year: number; periodLabel?: string; rows: CombinedTaxMonth[] }) {
  const total = rows.reduce(
    (sum, row) => ({
      income: roundMoney(sum.income + row.income),
      expenses: roundMoney(sum.expenses + row.expenses),
      salesVat7: roundMoney(sum.salesVat7 + row.salesVat7),
      salesVat19: roundMoney(sum.salesVat19 + row.salesVat19),
      expenseVat19: roundMoney(sum.expenseVat19 + row.expenseVat19),
      expenseVat7: roundMoney(sum.expenseVat7 + row.expenseVat7),
      tax: roundMoney(sum.tax + row.tax),
      beforeTax: roundMoney(sum.beforeTax + row.beforeTax),
      afterTax: roundMoney(sum.afterTax + row.afterTax),
    }),
    { income: 0, expenses: 0, salesVat7: 0, salesVat19: 0, expenseVat19: 0, expenseVat7: 0, tax: 0, beforeTax: 0, afterTax: 0 },
  )
  const totalLabel = periodLabel && periodLabel !== String(year) ? "Итог квартала" : "Годовой итог"
  return (
    <section data-combined-tax="" className="overflow-x-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h3 className="text-lg font-semibold">Налог</h3>
      <p className="mt-1 text-sm text-muted-foreground">Примерно, сумма трёх колонок: Brötli 7%, Gartenarbeit 19%, Brötli Printen 7%.</p>
      <table className="summary-zebra mt-3 w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th className="py-2 pr-3 font-medium">Месяц</th>
            <th className="py-2 pr-3 text-right font-medium">Evgeniys Einnahmen</th>
            <th className="py-2 pr-3 text-right font-medium">Расходы</th>
            <th className="py-2 pr-3 text-right font-medium">Налоги</th>
            <th className="py-2 pr-3 text-right font-medium">Итого</th>
            <th className="py-2 text-right font-medium">после налога</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.month} className="border-t">
              <td className="py-2 pr-3">{auszugMonthLabel(row.month)}</td>
              <td className={`py-2 pr-3 text-right tabular-nums ${MONEY_IN}`}>{formatPrice(row.income)}</td>
              <td className={`py-2 pr-3 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(row.expenses)}</td>
              <td className={`py-2 pr-3 text-right tabular-nums ${tone(row.tax)}`}>{formatPrice(row.tax)}</td>
              <td className={`py-2 pr-3 text-right tabular-nums ${tone(row.beforeTax)}`}>{formatPrice(row.beforeTax)}</td>
              <td className={`py-2 text-right tabular-nums ${tone(row.afterTax)}`}>{formatPrice(row.afterTax)}</td>
            </tr>
          ))}
          <tr className="border-t font-medium">
            <td className="py-2 pr-3">Итого {periodLabel ?? year}</td>
            <td className={`py-2 pr-3 text-right tabular-nums ${MONEY_IN}`}>{formatPrice(total.income)}</td>
            <td className={`py-2 pr-3 text-right tabular-nums ${MONEY_OUT}`}>{formatPrice(total.expenses)}</td>
            <td className={`py-2 pr-3 text-right tabular-nums ${tone(total.tax)}`}>{formatPrice(total.tax)}</td>
            <td className={`py-2 pr-3 text-right tabular-nums ${tone(total.beforeTax)}`}>{formatPrice(total.beforeTax)}</td>
            <td className={`py-2 text-right tabular-nums ${tone(total.afterTax)}`}>{formatPrice(total.afterTax)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-sm text-muted-foreground">
        {totalLabel}: НДС с продаж 7% {formatPrice(total.salesVat7)}. {totalLabel}: НДС с продаж Gartenarbeit (19%) {formatPrice(total.salesVat19)}. {totalLabel}: НДС уплачен внутри расходов (19%) {formatPrice(total.expenseVat19)}. {totalLabel}: НДС уплачен внутри расходов (7%) {formatPrice(total.expenseVat7)}.
      </p>
    </section>
  )
}

function tone(value: number) {
  return value < 0 ? MONEY_OUT : MONEY_IN
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
