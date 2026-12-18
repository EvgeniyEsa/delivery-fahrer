"use client"

import { useState, useTransition } from "react"
import { Loader2 } from "lucide-react"

import { pullAmazonOrders } from "@/app/(dashboard)/amazon/actions"
import { InvoiceDocument } from "@/components/invoice-document"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { AmazonOrder } from "@/lib/amazon"
import { formatEuro, type Invoice } from "@/lib/invoice-math"

export function AmazonBoard({
  configured,
  syncedAt,
  orders,
  stats,
  invoices,
  hideEmpty = false,
}: {
  configured: boolean
  syncedAt: string | null
  orders: AmazonOrder[]
  hideEmpty?: boolean
  stats: {
    count: number
    business: number
    withInvoice: number
    totals: Array<[string, number]>
  }
  invoices: Record<string, Invoice>
}) {
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const openInvoice = openId ? invoices[openId] : null

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Статистика</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Заказов" value={String(stats.count)} />
            <Stat label="Amazon Business" value={String(stats.business)} />
            <Stat label="Счетов можно скачать" value={String(stats.withInvoice)} />
          </div>
          <p className="text-sm text-muted-foreground">
            {stats.totals.length === 0
              ? "Сумм пока нет."
              : stats.totals
                  .map(([currency, amount]) =>
                    currency === "EUR" ? formatEuro(amount) : `${amount.toFixed(2)} ${currency}`,
                  )
                  .join(", ")}
            {syncedAt ? ` Последняя загрузка: ${syncedAt.slice(0, 16).replace("T", " ")} UTC.` : ""}
          </p>
          <div className="flex flex-col items-start gap-2">
            <Button
              type="button"
              disabled={pending || !configured}
              onClick={() => {
                setError(null)
                setMessage(null)
                startTransition(async () => {
                  const result = await pullAmazonOrders()
                  if (!result.ok) {
                    setError(result.error)
                    return
                  }
                  setMessage(
                    `Новых: ${result.imported}. Обновлено: ${result.updated}. Всего в базе: ${result.kept}.`,
                  )
                })
              }}
            >
              {pending ? <Loader2 className="animate-spin" /> : null}
              Подтянуть заказы
            </Button>
            {!configured ? (
              <p className="max-w-xl text-sm text-muted-foreground">
                В Railway ещё нет AMAZON_CLIENT_ID, AMAZON_CLIENT_SECRET и AMAZON_REFRESH_TOKEN.
              </p>
            ) : null}
            {error ? <p className="max-w-xl text-sm text-destructive">{error}</p> : null}
            {message ? <p className="max-w-xl text-sm text-muted-foreground">{message}</p> : null}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Заказы</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {orders.length === 0 ? (
            hideEmpty ? null : <p className="text-sm text-muted-foreground">Заказов Amazon ещё нет.</p>
          ) : (
            orders.map((order) => (
              <article key={order.orderId} className="rounded-lg border px-3 py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {order.orderId}
                    {order.business ? " · Business" : ""}
                  </span>
                  <span className="tabular-nums">
                    {order.total == null
                      ? "суммы нет"
                      : order.currency === "EUR"
                        ? formatEuro(order.total)
                        : `${order.total.toFixed(2)} ${order.currency}`}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  {[order.createdOn, order.companyName || order.buyerName, order.status]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {order.items.length > 0 ? (
                  <ul className="mt-2 flex flex-col gap-1">
                    {order.items.map((item) => (
                      <li key={`${item.asin}-${item.sku}-${item.title}`}>
                        {item.title}
                        {item.sku ? ` ${item.sku}` : ""} × {item.quantity}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {invoices[order.orderId] ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => setOpenId(openId === order.orderId ? null : order.orderId)}
                  >
                    {openId === order.orderId ? "Скрыть счёт" : "Счёт"}
                  </Button>
                ) : null}
              </article>
            ))
          )}
        </CardContent>
      </Card>
      {openInvoice ? <InvoiceDocument invoice={openInvoice} /> : null}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/50 px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-medium tabular-nums">{value}</div>
    </div>
  )
}
