import type { Metadata } from "next"
import Link from "next/link"
import { connection } from "next/server"
import { Suspense } from "react"

import { ClientFinder } from "@/components/client-finder"
import { OfficeSlipEditor } from "@/components/office-slip-editor"
import { OrderSummary } from "@/components/order-summary"
import { listSubscribers } from "@/lib/subscribers"

export const metadata: Metadata = {
  title: "Накладные",
}

export default function SummaryEditPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string; from?: string; saved?: string }>
}) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Открываем сводку…</p>}>
      <SummaryEdit searchParams={searchParams} />
    </Suspense>
  )
}

async function SummaryEdit({
  searchParams,
}: {
  searchParams: Promise<{ client?: string; from?: string; saved?: string }>
}) {
  await connection()
  const { client, from, saved } = await searchParams
  const subscribers = await listSubscribers({ published: true })
  const clients = subscribers
    .filter((subscriber) => !subscriber.archivedAt)
    .map((subscriber) => ({
      id: subscriber.id,
      name: subscriber.name.trim() || "Без имени",
      address: subscriber.address.trim(),
      email: subscriber.email.trim(),
      segment: subscriber.segment === "b2b" ? ("b2b" as const) : ("b2c" as const),
    }))
    .sort((left, right) => left.name.localeCompare(right.name, "ru") || left.address.localeCompare(right.address, "de"))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/invoices" className="w-fit text-sm text-muted-foreground underline">
          К счетам
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Накладные клиента</h1>
      </div>
      {saved === "1" ? <p className="text-sm">Сводка сохранена. Клиент видит эти числа, даты и названия.</p> : null}
      {saved === "slip" ? <p className="text-sm">Накладная сохранена. Клиент видит её, и счёт берёт эти позиции.</p> : null}
      {saved === "empty" ? <p className="text-sm text-destructive">Нельзя убрать все позиции. Иначе вернётся постоянный заказ.</p> : null}
      {saved === "0" ? <p className="text-sm text-destructive">Не удалось сохранить.</p> : null}
      <ClientFinder clients={clients} selected={client ?? ""} />
      {client ? <OfficeSlipEditor subscriberId={client} from={from} /> : null}
      {client ? <OrderSummary subscriberId={client} from={from} edit /> : null}
    </div>
  )
}
