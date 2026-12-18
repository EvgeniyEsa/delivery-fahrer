import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { findOfficeDriver, listOfficeDrivers } from "@/lib/office-drivers"

export const metadata: Metadata = {
  title: "Экран водителя",
}

export default function DriverScreenPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
      <DriverScreen params={params} />
    </Suspense>
  )
}

async function DriverScreen({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const driver = findOfficeDriver(await listOfficeDrivers(), id)
  if (!driver) notFound()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/drivers" className="w-fit text-sm text-muted-foreground underline">
          К водителям
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{driver.name}</h1>
        <p className="text-sm text-muted-foreground">Экран этого водителя.</p>
      </div>
      {driver.current ? (
        <p className="text-sm">
          <Link href="/driver" className="underline">
            Открыть экран смены
          </Link>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Экран этого водителя ещё не подключён.</p>
      )}
      <p className="flex flex-wrap gap-3 text-sm">
        <Link href={`/drivers/${driver.id}/stats`} className="underline">
          Статистика
        </Link>
        <Link href={`/drivers/${driver.id}/pay`} className="underline">
          Оплата
        </Link>
      </p>
    </div>
  )
}
