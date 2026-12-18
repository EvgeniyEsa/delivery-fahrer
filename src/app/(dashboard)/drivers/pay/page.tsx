import type { Metadata } from "next"
import Link from "next/link"
import { connection } from "next/server"
import { Suspense } from "react"

import { listOfficeDrivers } from "@/lib/office-drivers"

export const metadata: Metadata = {
  title: "Оплата водителей",
}

export default function DriversPayPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
      <DriversPay />
    </Suspense>
  )
}

async function DriversPay() {
  await connection()
  const drivers = await listOfficeDrivers()
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Оплата</h1>
        <p className="text-sm text-muted-foreground">Оплата открывается отдельно для каждого водителя.</p>
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {drivers.map((driver) => (
          <li key={driver.id}>
            <Link href={`/drivers/${driver.id}/pay`} className="underline">
              {driver.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
