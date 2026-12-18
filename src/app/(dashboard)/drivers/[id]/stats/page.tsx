import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { listDeliveryTimes } from "@/lib/delivery-log"
import { driverDayStats, filterDriverStats, formatDriverDay, formatDriverHours, statsMonths } from "@/lib/driver-day-stats"
import { readDriverPay } from "@/lib/driver-pay"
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
          Рабочие дни: часы, километры и клиенты. Клиенты в итоге — сумма по показанным дням.
        </p>
      </div>
      {all.days.length === 0 ? (
        <p className="text-sm text-muted-foreground">Рабочих дней пока нет.</p>
      ) : (
        <>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Месяц
              <select name="month" defaultValue={month} className="h-10 rounded-lg border bg-background px-3">
                <option value="">Все месяцы</option>
                {statsMonths().map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Число
              <select name="day" defaultValue={day} className="h-10 rounded-lg border bg-background px-3">
                <option value="">Все числа</option>
                {Array.from({ length: 31 }, (_, index) => String(index + 1)).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <button className="h-10 rounded-lg bg-foreground px-4 text-sm text-background">Показать</button>
          </form>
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
                  </tr>
                </thead>
                <tbody>
                  {stats.days.map((row) => (
                    <tr key={row.day}>
                      <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">{formatDriverDay(row.day)}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{formatDriverHours(row.minutes)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{row.km == null ? "—" : row.km}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{row.clients}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="whitespace-nowrap py-1.5 pr-3">{filtered ? "Итого" : "Все дни"}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{formatDriverHours(stats.total.minutes)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.km == null ? "—" : stats.total.km}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{stats.total.clients}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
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
