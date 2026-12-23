import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { logoutPrinten } from "@/app/printen/actions"
import { PrintenPortalNav } from "@/components/printen-portal-nav"
import { SlipRechnung } from "@/components/slip-rechnung"
import { todayInBerlin } from "@/lib/delivery-date"
import { upcomingInvoiceNumber } from "@/lib/invoices"
import { hasOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"

export const metadata: Metadata = {
  title: "Rechnung generieren",
}

export default function PrintenRechnungPage() {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-muted-foreground">Rechnung wird geladen…</p>}>
      <PrintenRechnungBody />
    </Suspense>
  )
}

async function PrintenRechnungBody() {
  await connection()
  const printen = await hasPrintenSession()
  const office = await hasOfficeSession()
  if (!printen && !office) redirect("/printen")
  const today = todayInBerlin()
  const [year, month] = today.split("-")
  const from = `${year}-${month}-01`
  const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
  const to = `${year}-${month}-${String(last).padStart(2, "0")}`
  const nextNumber = await upcomingInvoiceNumber()

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Учёт Printen</h1>
          <p className="text-sm text-muted-foreground">Printen</p>
        </div>
        <form action={logoutPrinten}>
          <button type="submit" className="text-sm text-muted-foreground">
            Выйти
          </button>
        </form>
      </div>
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
        <PrintenPortalNav active="rechnung" />
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-2xl font-semibold tracking-tight">Rechnung generieren</h2>
            <p className="text-sm text-muted-foreground">
              Загрузите PDF накладной Amazon. Система покажет покупателя, адрес и позиции. Счёт
              создаётся тем же шаблоном Rechnung, номер {office ? "вписывается" : `${nextNumber} ставится`} в момент создания.
            </p>
          </div>
          <SlipRechnung from={from} to={to} nextNumber={nextNumber} manualNumber={office} />
        </div>
      </div>
    </main>
  )
}
