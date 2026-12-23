import type { Metadata } from "next"
import { connection } from "next/server"

import { AmazonItemsFill } from "@/components/amazon-items-fill"
import { AmazonOrderTable } from "@/components/amazon-order-table"
import { loadOrderItems } from "@/lib/amazon-sp-api"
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
          <AmazonOrderTable orders={result.orders} items={items} complete={result.complete} />
        </>
      ) : (
        <p className="text-sm text-destructive">{result.error}</p>
      )}
    </div>
  )
}
