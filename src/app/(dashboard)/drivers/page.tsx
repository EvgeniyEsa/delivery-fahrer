import type { Metadata } from "next"
import Link from "next/link"
import { connection } from "next/server"
import { Suspense } from "react"

import { listOfficeDrivers } from "@/lib/office-drivers"

export const metadata: Metadata = {
  title: "Водители",
}

export default function DriversPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
      <DriversList />
    </Suspense>
  )
}

async function DriversList() {
  await connection()
  const drivers = await listOfficeDrivers()
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Водители</h1>
        <p className="text-sm text-muted-foreground">У каждого водителя свой экран и своя статистика.</p>
      </div>
      <ul className="flex flex-col gap-3">
        {drivers.map((driver) => (
          <li key={driver.id} className="rounded-xl border px-4 py-3">
            <p className="font-medium">{driver.name}</p>
            <p className="mt-1 flex flex-wrap gap-3 text-sm">
              <Link href={`/drivers/${driver.id}`} className="underline">
                Экран
              </Link>
              <Link href={`/drivers/${driver.id}/stats`} className="underline">
                Статистика
              </Link>
              <Link href={`/drivers/${driver.id}/pay`} className="underline">
                Оплата
              </Link>
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
