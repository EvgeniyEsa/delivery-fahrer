import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { listDeliveryTimes } from "@/lib/delivery-log"
import { driverDayStats, formatDriverDay, formatDriverHours } from "@/lib/driver-day-stats"
import { readDriverPay } from "@/lib/driver-pay"
import { findOfficeDriver, listOfficeDrivers } from "@/lib/office-drivers"
import { readRoutePlans } from "@/lib/route-plan-store"

export const metadata: Metadata = {
  title: "Статистика водителя",
}

export default function DriverStatsPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
      <DriverStats params={params} />
    </Suspense>
  )
}

async function DriverStats({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const driver = findOfficeDriver(await listOfficeDrivers(), id)
  if (!driver) notFound()

  const stats = driver.current
    ? await liveStats()
    : driverDayStats({ days: {}, starts: {}, times: {}, plans: {} })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={`/drivers/${driver.id}`} className="w-fit text-sm text-muted-foreground underline">
          К экрану
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Статистика: {driver.name}</h1>
        <p className="text-sm text-muted-foreground">
          Все рабочие дни: часы, километры, доставки, остановки и клиенты. Клиенты в итоге — сумма по дням.
        </p>
      </div>
      {stats.days.length === 0 ? (
        <p className="text-sm text-muted-foreground">Рабочих дней пока нет.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white px-3 py-2 text-sm text-zinc-900 ring-1 ring-zinc-200">
          <table className="summary-zebra w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-zinc-500">
                <th className="py-2 pr-3 font-medium">Дата</th>
                <th className="px-2 py-2 text-right font-medium">Часы</th>
                <th className="px-2 py-2 text-right font-medium">Км</th>
                <th className="px-2 py-2 text-right font-medium">Доставки</th>
                <th className="px-2 py-2 text-right font-medium">Остановки</th>
                <th className="px-2 py-2 text-right font-medium">Клиенты</th>
              </tr>
            </thead>
            <tbody>
              {stats.days.map((row) => (
                <tr key={row.day}>
                  <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">{formatDriverDay(row.day)}</td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{formatDriverHours(row.minutes)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{row.km == null ? "—" : row.km}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{row.deliveries}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{row.stops}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{row.clients}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="whitespace-nowrap py-1.5 pr-3">Все дни</td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{formatDriverHours(stats.total.minutes)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.km == null ? "—" : stats.total.km}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.deliveries}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.stops}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.clients}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

async function liveStats() {
  const [pay, times, plans] = await Promise.all([readDriverPay(), listDeliveryTimes(), readRoutePlans()])
  return driverDayStats({
    days: pay.days,
    starts: pay.starts,
    times: Object.fromEntries(times),
    plans,
  })
}
