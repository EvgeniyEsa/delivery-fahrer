import type { Metadata } from "next"
import { connection } from "next/server"

import { AmazonItemsFill } from "@/components/amazon-items-fill"
import { loadOrderItems, type AmazonSpOrder } from "@/lib/amazon-sp-api"
import { amazonOrderStatusLabel, formatAmazonOrderDate, formatAmazonOrderItems, formatAmazonSalesTotal, sortAmazonOrdersNewestFirst } from "@/lib/amazon-sp-order-view"
import { loadAmazonSpOrders } from "./actions"

export const metadata: Metadata = {
  title: "Заказы Amazon",
}

export default async function AmazonSpOrdersPage() {
  await connection()
  const result = await loadAmazonSpOrders()
  const items = await loadOrderItems()
  const missing = result.ok ? result.orders.filter((order) => !items[order.orderId]?.length).length : 0

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Заказы Amazon</h1>
        <p className="text-sm text-muted-foreground">
          Все заказы Amazon.de с 1 января 2010 года. В маршрут фургона они не попадают.
        </p>
      </div>
      {result.ok ? (
        <>
          <AmazonItemsFill orderIds={result.orders.map((order) => order.orderId)} missing={missing} />
          <OrderTable orders={result.orders} items={items} complete={result.complete} />
        </>
      ) : (
        <p className="text-sm text-destructive">{result.error}</p>
      )}
    </div>
  )
}

function OrderTable({
  orders,
  items,
  complete,
}: {
  orders: AmazonSpOrder[]
  items: Record<string, { title: string; quantity: number }[]>
  complete: boolean
}) {
  if (orders.length === 0) return <p className="text-sm text-muted-foreground">Заказов нет.</p>
  return (
    <div className="overflow-x-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <p className="pb-3 text-sm">
        Всего {orders.length}. Сумма продаж {formatAmazonSalesTotal(orders) || "—"}
        {complete ? "" : ". Список обрезан, страницы Amazon ещё остались."}
      </p>
      <table className="summary-zebra w-full text-left text-sm">
        <thead>
          <tr>
            <th className="py-2 pr-3 font-medium">Номер</th>
            <th className="py-2 pr-3 font-medium">Товар</th>
            <th className="py-2 pr-3 font-medium">Дата</th>
            <th className="py-2 pr-3 font-medium">Статус</th>
            <th className="py-2 text-right font-medium">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {sortAmazonOrdersNewestFirst(orders).map((order) => (
            <tr key={order.orderId} className="border-t">
              <td className="py-2 pr-3">{order.orderId}</td>
              <td className="py-2 pr-3">{formatAmazonOrderItems(items[order.orderId]) || "—"}</td>
              <td className="py-2 pr-3">{formatAmazonOrderDate(order.date)}</td>
              <td className="py-2 pr-3">{amazonOrderStatusLabel(order.status)}</td>
              <td className="py-2 text-right tabular-nums">{order.amount ? `${order.amount} ${order.currency}` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
