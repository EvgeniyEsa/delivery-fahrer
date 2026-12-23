import { formatPrice } from "@/lib/product-types"
import type { ProfitMonthSummary } from "@/lib/profit-month"
import type { ProfitQuarterSummary } from "@/lib/profit-quarter"
import type { CatalogMismatch } from "@/lib/profit-catalog-check"
import type { BankReconciliation } from "@/lib/profit-bank"
import type { PurchaseInvoice } from "@/lib/profit-entities"

function money(value: number | null) {
  return value == null ? "нет данных" : formatPrice(value)
}

function MonthTable({ month }: { month: ProfitMonthSummary }) {
  const rows = [
    ["Выручка товаров", month.goodsRevenue],
    ["Доставка", month.deliveryRevenue],
    ["Nachbestellung", month.nachbestellungRevenue],
    ["Себестоимость", month.cogs],
    ["Валовая прибыль", month.grossProfit],
    ["Расходы", month.expenses],
    ["Налог к уплате", month.taxPayable],
    ["Потери", month.losses],
    ["Чистая прибыль", month.netProfit],
  ] as const
  return (
    <section className="rounded-xl bg-card ring-1 ring-foreground/10">
      <h2 className="border-b px-5 py-3 text-base font-medium">{month.month}</h2>
      <table className="summary-zebra w-full text-sm">
        <thead>
          <tr>
            <th className="px-5 py-2 text-left font-medium">Строка</th>
            <th className="px-5 py-2 text-right font-medium">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <td className="px-5 py-2">{label}</td>
              <td className="px-5 py-2 text-right tabular-nums">{money(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="border-t px-5 py-3 text-sm">
        <summary>Раскрыть до заказов и дыр</summary>
        <ul className="mt-2 flex flex-col gap-1">
          {month.sales.map((sale) => (
            <li key={`${sale.orderNumber}-${sale.sku}-${sale.name}`}>
              {sale.deliveryDate} {sale.orderNumber} {sale.name} × {sale.quantity}: {money(sale.amount)}
            </li>
          ))}
          {month.gaps.map((gap) => (
            <li key={`${gap.kind}-${gap.detail}`}>{gap.detail}</li>
          ))}
        </ul>
      </details>
    </section>
  )
}

export function ProfitQuarterView({
  quarter,
  mismatches,
  invoices,
  bank,
}: {
  quarter: ProfitQuarterSummary
  mismatches: CatalogMismatch[]
  invoices: PurchaseInvoice[]
  bank: BankReconciliation
}) {
  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
        <p className="text-sm text-muted-foreground">Чистая прибыль за 4 квартал 2026</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums">{money(quarter.netProfit)}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Октябрь, ноябрь и декабрь. Если данных не хватает, итог не закрывается.
        </p>
      </section>
      {quarter.months.map((month) => (
        <MonthTable key={month.month} month={month} />
      ))}
      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <h2 className="border-b px-5 py-3 text-base font-medium">Квартальный итог</h2>
        <table className="summary-zebra w-full text-sm">
          <thead>
            <tr>
              <th className="px-5 py-2 text-left font-medium">Строка</th>
              <th className="px-5 py-2 text-right font-medium">Сумма</th>
            </tr>
          </thead>
          <tbody>
            <tr><td className="px-5 py-2">Выручка товаров</td><td className="px-5 py-2 text-right">{money(quarter.goodsRevenue)}</td></tr>
            <tr><td className="px-5 py-2">Доставка</td><td className="px-5 py-2 text-right">{money(quarter.deliveryRevenue)}</td></tr>
            <tr><td className="px-5 py-2">Nachbestellung</td><td className="px-5 py-2 text-right">{money(quarter.nachbestellungRevenue)}</td></tr>
            <tr><td className="px-5 py-2">Себестоимость</td><td className="px-5 py-2 text-right">{money(quarter.cogs)}</td></tr>
            <tr><td className="px-5 py-2">Валовая прибыль</td><td className="px-5 py-2 text-right">{money(quarter.grossProfit)}</td></tr>
            <tr><td className="px-5 py-2">Расходы</td><td className="px-5 py-2 text-right">{money(quarter.expenses)}</td></tr>
            <tr><td className="px-5 py-2">Налоги</td><td className="px-5 py-2 text-right">{money(quarter.taxPayable)}</td></tr>
            <tr><td className="px-5 py-2">Потери</td><td className="px-5 py-2 text-right">{money(quarter.losses)}</td></tr>
            <tr><td className="px-5 py-2">Чистая прибыль</td><td className="px-5 py-2 text-right">{money(quarter.netProfit)}</td></tr>
          </tbody>
        </table>
      </section>
      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <h2 className="border-b px-5 py-3 text-base font-medium">Накладные</h2>
        <ul className="px-5 py-3 text-sm">
          {invoices.map((invoice) => (
            <li key={invoice.id}>{invoice.bakery} {invoice.invoiceNumber} от {invoice.invoiceDate}: {formatPrice(invoice.amountGross)}</li>
          ))}
        </ul>
      </section>
      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <h2 className="border-b px-5 py-3 text-base font-medium">Каталог и Bruttopreis</h2>
        <table className="summary-zebra w-full text-sm">
          <thead>
            <tr>
              <th className="px-5 py-2 text-left font-medium">Товар</th>
              <th className="px-5 py-2 text-right font-medium">Каталог</th>
              <th className="px-5 py-2 text-right font-medium">Накладная</th>
            </tr>
          </thead>
          <tbody>
            {mismatches.map((row) => (
              <tr key={row.sku}>
                <td className="px-5 py-2">{row.name}</td>
                <td className="px-5 py-2 text-right">{formatPrice(row.catalog)}</td>
                <td className="px-5 py-2 text-right">{formatPrice(row.bruttopreis)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <h2 className="border-b px-5 py-3 text-base font-medium">Сверка банка</h2>
        <p className="px-5 py-3 text-sm">{bank.note}</p>
        <table className="summary-zebra w-full text-sm">
          <thead>
            <tr>
              <th className="px-5 py-2 text-left font-medium">Дата</th>
              <th className="px-5 py-2 text-left font-medium">Операция</th>
              <th className="px-5 py-2 text-right font-medium">Сумма</th>
            </tr>
          </thead>
          <tbody>
            {bank.missing.map((row) => (
              <tr key={row.statementLineId} className="bg-amber-50">
                <td className="px-5 py-2">{row.date}</td>
                <td className="px-5 py-2">{row.counterparty} {row.purpose}</td>
                <td className="px-5 py-2 text-right">{formatPrice(row.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
