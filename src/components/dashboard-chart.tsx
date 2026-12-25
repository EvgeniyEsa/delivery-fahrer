import { connection } from "next/server"

import { dashboardOrderChart } from "@/lib/dashboard-chart"
import { todayInBerlin } from "@/lib/delivery-date"
import { listStoredOrders } from "@/lib/orders"
import { readCancelledOrders } from "@/lib/cancelled-orders"

const MONTHS = [
  "январь",
  "февраль",
  "март",
  "апрель",
  "май",
  "июнь",
  "июль",
  "август",
  "сентябрь",
  "октябрь",
  "ноябрь",
  "декабрь",
]

export async function DashboardChart() {
  await connection()
  const today = todayInBerlin()
  let error: string | null = null
  let orders: Awaited<ReturnType<typeof listStoredOrders>> = []
  try {
    orders = await listStoredOrders()
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Не удалось прочитать заказы"
  }
  const cancelled = await readCancelledOrders()
  const chart = dashboardOrderChart(orders, today, cancelled.ids, cancelled.shopifyIds)
  const monthName = MONTHS[Number(today.slice(5, 7)) - 1] ?? chart.month

  return (
    <section data-dashboard-chart="" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">График заказов</h1>
        <p className="text-sm text-muted-foreground">
          {monthName} {today.slice(0, 4)}. Всего {chart.total}.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex h-64 items-end gap-1 overflow-x-auto rounded-xl bg-card px-3 py-4 ring-1 ring-foreground/10">
        {chart.days.map((day) => (
          <div key={day.day} className="flex min-w-6 flex-1 flex-col items-center gap-1">
            <span className="text-[10px] tabular-nums text-muted-foreground">{day.count || ""}</span>
            <div
              className="w-full rounded-t bg-foreground"
              style={{ height: `${Math.max(day.count ? 8 : 2, Math.round((day.count / chart.max) * 180))}px` }}
              title={`${day.day}: ${day.count}`}
            />
            <span className="text-[10px] tabular-nums text-muted-foreground">{day.label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
