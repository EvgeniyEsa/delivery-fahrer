import type { Metadata } from "next"
import Link from "next/link"
import { connection } from "next/server"
import { Suspense } from "react"

import { AmazonBoard } from "@/components/amazon-board"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { amazonConfigured, amazonInvoice, amazonStats, readAmazonStore } from "@/lib/amazon"
import { getAmazonBalances } from "@/lib/amazon-balance"
import { formatPrice } from "@/lib/product-types"
import { loadAmazonSpOrders } from "./orders/actions"

export async function loadAmazonBalances() {
  return getAmazonBalances()
}

export const metadata: Metadata = {
  title: "Amazon",
}

export default function AmazonPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Amazon</h1>
        <p className="text-sm text-muted-foreground">
          Продажи и заказы из Seller Central. В маршрут фургона они не попадают.
          Счёт B2B строится только по сумме, которую прислал Amazon, и только для
          Amazon Business.{" "}
          <Link href="/amazon/orders" className="underline">
            Заказы за 30 дней
          </Link>
        </p>
      </div>
      <Suspense fallback={<AmazonFallback />}>
        <AmazonSection />
      </Suspense>
    </div>
  )
}

async function AmazonSection() {
  await connection()
  const [store, live, balances] = await Promise.all([readAmazonStore(), loadAmazonSpOrders(), loadAmazonBalances()])
  const stats = amazonStats(store.orders)
  const invoices = Object.fromEntries(
    store.orders.flatMap((order) => {
      const invoice = amazonInvoice(order)
      return invoice ? [[order.orderId, invoice]] : []
    }),
  )
  const liveCount = live.ok ? live.orders.length : 0
  return (
    <>
      {balances.ok ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <p className="text-lg font-medium">Доступно: {formatPrice(balances.available)}</p>
          <p className="text-lg font-medium">Общий баланс: {formatPrice(balances.total)}</p>
          <p className="text-lg font-medium">Отложено: {formatPrice(balances.deferred)}</p>
        </div>
      ) : (
        <p className="text-sm text-destructive">{balances.error}</p>
      )}
      {liveCount > 0 ? (
        <p className="text-sm">
          Всего {liveCount} заказов Amazon.de.{" "}
          <Link href="/amazon/orders" className="underline">
            Открыть список
          </Link>
        </p>
      ) : null}
      <AmazonBoard
        configured={amazonConfigured()}
        syncedAt={store.syncedAt}
        orders={store.orders}
        stats={stats}
        invoices={invoices}
        hideEmpty={liveCount > 0}
      />
    </>
  )
}

function AmazonFallback() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Amazon</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </CardContent>
    </Card>
  )
}
