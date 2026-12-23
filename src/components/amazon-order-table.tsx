import type { AmazonSpOrder } from "@/lib/amazon-sp-api"
import {
  amazonOrderMonthGroups,
  amazonOrderMonthLabel,
  amazonOrderMonthProducts,
  amazonOrderStatusLabel,
  formatAmazonOrderDate,
  formatAmazonOrderItems,
  formatAmazonSalesTotal,
} from "@/lib/amazon-sp-order-view"

export function AmazonOrderTable({
  orders,
  items,
  complete,
}: {
  orders: AmazonSpOrder[]
  items: Record<string, { title: string; quantity: number }[]>
  complete: boolean
}) {
  if (orders.length === 0) return <p className="text-sm text-muted-foreground">Заказов нет.</p>
  const groups = amazonOrderMonthGroups(orders)
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Всего {orders.length}. Сумма продаж {formatAmazonSalesTotal(orders) || "—"}
        {complete ? "" : ". Список обрезан, страницы Amazon ещё остались."}
      </p>
      {groups.map((group) => {
        const products = amazonOrderMonthProducts(group.orders, items)
        return (
          <section key={group.month || "undated"} data-amazon-month={group.month || "undated"} className="overflow-x-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h3 className="text-sm font-medium">{amazonOrderMonthLabel(group.month)}</h3>
            <p className="pb-3 text-sm text-muted-foreground">
              Всего {group.orders.length}. Сумма продаж {formatAmazonSalesTotal(group.orders) || "—"}
            </p>
            {products.length > 0 ? (
              <ul className="mb-3 flex flex-col gap-1 text-sm">
                {products.map((product) => (
                  <li key={product.title}>
                    {product.title} × {product.quantity}
                  </li>
                ))}
              </ul>
            ) : null}
            <table className="summary-zebra w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="py-2 pr-3 font-medium">Дата</th>
                  <th className="py-2 pr-3 font-medium">Номер</th>
                  <th className="py-2 pr-3 font-medium">Товар</th>
                  <th className="py-2 pr-3 font-medium">Статус</th>
                  <th className="py-2 text-right font-medium">Сумма</th>
                </tr>
              </thead>
              <tbody>
                {group.orders.map((order) => (
                  <tr key={order.orderId} className="border-t">
                    <td className="py-2 pr-3 whitespace-nowrap">{formatAmazonOrderDate(order.date)}</td>
                    <td className="py-2 pr-3">{order.orderId}</td>
                    <td className="py-2 pr-3">{formatAmazonOrderItems(items[order.orderId]) || "—"}</td>
                    <td className="py-2 pr-3">{amazonOrderStatusLabel(order.status)}</td>
                    <td className="py-2 text-right tabular-nums">{order.amount ? `${order.amount} ${order.currency}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )
      })}
    </div>
  )
}
