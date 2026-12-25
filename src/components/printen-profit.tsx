import { AMAZON_ORDERS_CACHE_NOTE } from "@/lib/amazon-sp-order-view"
import { formatPrice } from "@/lib/product-types"
import type { PrintenProfit } from "@/lib/printen-profit"

const MONEY_IN = "text-green-600 dark:text-green-400"
const MONEY_OUT = "text-red-600 dark:text-red-400"

export function PrintenProfitView({ profit }: { profit: PrintenProfit }) {
  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
        <p className="text-sm text-muted-foreground">Чистая прибыль Printen</p>
        <p className={`mt-1 text-3xl font-semibold tabular-nums ${MONEY_IN}`}>{formatPrice(profit.profit)}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Заказы Amazon <span className={MONEY_IN}>{formatPrice(profit.income)}</span> − затраты колонки Brötli Printen и Реклама Amazon{" "}
          <span className={MONEY_OUT}>{formatPrice(profit.costs)}</span>
        </p>
        {profit.ordersFromCache ? <p className="mt-2 text-sm text-amber-800">{AMAZON_ORDERS_CACHE_NOTE}</p> : null}
      </section>
      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <h2 className="border-b px-5 py-3 text-base font-medium">Доходы</h2>
        <dl className="flex flex-col gap-2 px-5 py-4 text-sm">
          <Row label="Amazon, оборот (Verkäufe insgesamt)" value={formatPrice(profit.amazonTurnover)} tone="in" />
          <Row label="Amazon, нетто-продажи" value={formatPrice(profit.amazonNetSales)} tone="in" />
          <Row label="Комиссии Amazon, уже вычтены" value={formatPrice(profit.amazonFees)} tone="out" />
          <Row label="Amazon, чистая выручка" value={formatPrice(profit.amazonIncome)} tone="in" />
          <Row label="Продажи в учёте" value={formatPrice(profit.sales)} tone="in" />
          <Row label="Итого доходы" value={formatPrice(profit.income)} tone="in" />
        </dl>
        <p className="border-t px-5 py-3 text-sm text-muted-foreground">
          Отчёт Seller: {profit.sold} продано, {profit.refunded} возврата, {profit.netUnits} нетто, средняя цена{" "}
          {formatPrice(profit.averagePrice)}. В строках отчёта дат нет. Отдельные заказы-счета в эту сумму не прибавляются.
          Позиций в обороте: {profit.saleLines.length}.
        </p>
        {profit.salesWithoutMoney > 0 ? (
          <p className="px-5 pb-4 text-sm text-muted-foreground">
            В учёте {profit.salesWithoutMoney} продаж без суммы в евро. В доходы они не входят.
          </p>
        ) : null}
      </section>
      <section className="rounded-xl bg-card ring-1 ring-foreground/10">
        <h2 className="border-b px-5 py-3 text-base font-medium">Затраты</h2>
        <dl className="flex flex-col gap-2 px-5 py-4 text-sm">
          <Row label="Закупки у пекарен" value={formatPrice(profit.purchases)} tone="out" />
          <Row label="Расходы" value={formatPrice(profit.expenses)} tone="out" />
          <Row label="Итого затраты" value={formatPrice(profit.costs)} tone="out" />
        </dl>
      </section>
    </div>
  )
}

function Row({ label, value, tone }: { label: string; value: string; tone: "in" | "out" }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt>{label}</dt>
      <dd className={`tabular-nums ${tone === "in" ? MONEY_IN : MONEY_OUT}`}>{value}</dd>
    </div>
  )
}
