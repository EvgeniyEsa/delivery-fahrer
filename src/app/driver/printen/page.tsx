import type { Metadata } from "next"
import Link from "next/link"
import { connection } from "next/server"
import { Suspense } from "react"

import { PrintenDriverList } from "@/components/printen-driver-list"
import { DriverLine } from "@/components/driver-prefs"
import { requireDriverSession } from "@/lib/driver-auth"
import { driverPhrase } from "@/lib/driver-phrases"
import { readDriverPrefs } from "@/lib/driver-prefs-server"
import { todayInBerlin } from "@/lib/delivery-date"
import { omitHiddenPrinten, readHiddenPrinten } from "@/lib/printen-hidden"
import { ledgerStock, listLedgerEntries } from "@/lib/printen-ledger"
import { applyPrintenNames, printenDisplayName, readPrintenNames } from "@/lib/printen-names"
import { orderPrintenRows, readPrintenDayOrder, readPrintenItemOrder } from "@/lib/printen-day-orders"
import { listPrintenPhotoStamps, printenPhotoKey } from "@/lib/printen-photos"
import { printenOrderLines, printenPickup } from "@/lib/printen-pickup"

export const metadata: Metadata = {
  title: "Printen",
}

export default function DriverPrintenPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string | string[] }>
}) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 py-5">
      <Suspense fallback={<p className="text-sm text-muted-foreground"><DriverLine phrase="printenLoading" /></p>}>
        <PrintenBody searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function PrintenBody({
  searchParams,
}: {
  searchParams: Promise<{ day?: string | string[] }>
}) {
  await connection()
  await requireDriverSession()
  const { lang } = await readDriverPrefs()
  const params = await searchParams
  const requested = Array.isArray(params.day) ? params.day[0] : params.day
  const day = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : todayInBerlin()
  const back = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? `/driver?day=${requested}` : "/driver"
  const names = await readPrintenNames()
  const stock = applyPrintenNames(ledgerStock(await listLedgerEntries()), names)
  const visible = omitHiddenPrinten(stock, await readHiddenPrinten())
  const order = await readPrintenDayOrder(day)
  const stamps = await listPrintenPhotoStamps()
  const ordered = order?.lines.map((line) => ({ ...line, item: printenDisplayName(line.party, line.item, names) }))
  const lines = orderPrintenRows(ordered ? printenOrderLines(stock, ordered) : printenPickup(visible), await readPrintenItemOrder()).map((line) => {
    const stamp = stamps[printenPhotoKey(line.party, line.item)]
    if (!stamp) return line
    return {
      ...line,
      image: `/printen-photo?party=${encodeURIComponent(line.party)}&item=${encodeURIComponent(line.item)}&v=${encodeURIComponent(stamp)}`,
    }
  })
  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Printen</h1>
        <Link href={back} className="text-sm text-muted-foreground">
          {driverPhrase(lang, "back")}
        </Link>
      </header>
      <PrintenDriverList lines={lines} />
    </>
  )
}
