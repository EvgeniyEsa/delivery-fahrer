import { connection } from "next/server"

import { loadAmazonSpOrders } from "@/app/(dashboard)/amazon/orders/actions"
import { AmazonItemsFill } from "@/components/amazon-items-fill"
import { AmazonOrderTable } from "@/components/amazon-order-table"
import { AmazonOrdersRefresh } from "@/components/amazon-orders-refresh"
import { loadOrderItems } from "@/lib/amazon-sp-api"
import { AMAZON_ORDERS_CACHE_NOTE } from "@/lib/amazon-sp-order-view"

export async function AmazonOrderLedger() {
  await connection()
  const result = await loadAmazonSpOrders()
  const items = await loadOrderItems()
  const missing = result.ok ? result.orders.filter((order) => !items[order.orderId]?.length).length : 0

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Заказы Amazon</h2>
        <p className="text-sm text-muted-foreground">
          Те же заказы, что в списке Amazon. В маршрут фургона они не попадают.
        </p>
        <p className="text-sm text-muted-foreground">Данные обновляются здесь автоматически.</p>
      </div>
      <AmazonOrdersRefresh />
      {result.ok ? (
        <>
          {result.fromCache ? <p className="text-sm text-amber-800">{AMAZON_ORDERS_CACHE_NOTE}</p> : null}
          <AmazonItemsFill orderIds={result.orders.map((order) => order.orderId)} missing={missing} />
          <AmazonOrderTable orders={result.orders} items={items} complete={result.complete} />
        </>
      ) : (
        <p className="text-sm text-destructive">{result.error}</p>
      )}
    </section>
  )
}
