import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { DriverStatsFilter } from "@/components/driver-stats-filter"
import { listDeliveryTimes } from "@/lib/delivery-log"
import { driverDayStats, filterDriverStats, formatDriverDay, formatDriverHours, statsMonths } from "@/lib/driver-day-stats"
import { readDriverPay } from "@/lib/driver-pay"
import { formatPayEuro } from "@/lib/driver-pay-math"
import { findOfficeDriver, listOfficeDrivers } from "@/lib/office-drivers"
import { readRoutePlans } from "@/lib/route-plan-store"

export const metadata: Metadata = {
  title: "Статистика водителя",
}

export default function DriverStatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ month?: string; day?: string }>
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
      <DriverStats params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function DriverStats({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ month?: string; day?: string }>
}) {
  await connection()
  const [{ id }, query] = await Promise.all([params, searchParams])
  const driver = findOfficeDriver(await listOfficeDrivers(), id)
  if (!driver) notFound()

  const all = driver.current
    ? await liveStats()
    : driverDayStats({ days: {}, starts: {}, times: {}, plans: {} })
  const month = query.month ?? ""
  const day = query.day ?? ""
  const stats = filterDriverStats(all, { month, day })
  const filtered = month !== "" || day !== ""

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={`/drivers/${driver.id}`} className="w-fit text-sm text-muted-foreground underline">
          К экрану
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Статистика: {driver.name}</h1>
        <p className="text-sm text-muted-foreground">
          Рабочие дни: часы, километры, клиенты, заработок без чаевых, чаевые и Punkten. Итог — сумма по показанным дням.
        </p>
      </div>
      {all.days.length === 0 ? (
        <p className="text-sm text-muted-foreground">Рабочих дней пока нет.</p>
      ) : (
        <>
          <DriverStatsFilter month={month} day={day} months={statsMonths()} />
          {stats.days.length === 0 ? (
            <p className="text-sm text-muted-foreground">В этом периоде рабочих дней нет.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl bg-white px-3 py-2 text-sm text-zinc-900 ring-1 ring-zinc-200">
              <table className="summary-zebra w-full border-separate border-spacing-0">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-2 pr-3 font-medium">Дата</th>
                    <th className="px-2 py-2 text-right font-medium">Часы</th>
                    <th className="px-2 py-2 text-right font-medium">Км</th>
                    <th className="px-2 py-2 text-right font-medium">Клиенты</th>
                    <th className="px-2 py-2 text-right font-medium">Заработал</th>
                    <th className="px-2 py-2 text-right font-medium">Чаевые</th>
                    <th className="px-2 py-2 text-right font-medium">Punkten</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.days.map((row) => (
                    <tr key={row.day}>
                      <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">{formatDriverDay(row.day)}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{formatDriverHours(row.minutes)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{row.km == null ? "—" : row.km}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{row.clients}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{row.earned == null ? "—" : formatPayEuro(row.earned)}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{row.tips == null ? "—" : formatPayEuro(row.tips)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{row.points == null ? "—" : row.points}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="whitespace-nowrap py-1.5 pr-3">{filtered ? "Итого" : "Все дни"}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{formatDriverHours(stats.total.minutes)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.km == null ? "—" : stats.total.km}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.clients}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{stats.total.earned == null ? "—" : formatPayEuro(stats.total.earned)}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{stats.total.tips == null ? "—" : formatPayEuro(stats.total.tips)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.points == null ? "—" : stats.total.points}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {stats.days.length > 0 ? (
            <p className="text-base font-semibold tabular-nums">
              Insgesamt: Einnahmen mit Trinkgeld{" "}
              {stats.total.withTips == null ? "—" : formatPayEuro(stats.total.withTips)}
            </p>
          ) : null}
        </>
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
