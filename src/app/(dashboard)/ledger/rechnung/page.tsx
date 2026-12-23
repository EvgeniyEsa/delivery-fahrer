import type { Metadata } from "next"
import { connection } from "next/server"

import { SlipRechnung } from "@/components/slip-rechnung"
import { todayInBerlin } from "@/lib/delivery-date"
import { upcomingInvoiceNumber } from "@/lib/invoices"

export const metadata: Metadata = {
  title: "Rechnung generieren",
}

export default async function SlipRechnungPage() {
  await connection()
  const today = todayInBerlin()
  const [year, month] = today.split("-")
  const from = `${year}-${month}-01`
  const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
  const to = `${year}-${month}-${String(last).padStart(2, "0")}`
  const nextNumber = await upcomingInvoiceNumber()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Rechnung generieren</h1>
        <p className="text-sm text-muted-foreground">
          Загрузите PDF накладной Amazon. Система покажет покупателя, адрес и позиции. Счёт
          создаётся тем же шаблоном Rechnung, номер вписывается в момент создания.
        </p>
      </div>
      <SlipRechnung from={from} to={to} nextNumber={nextNumber} manualNumber />
    </div>
  )
}
