import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { DocumentRange } from "@/components/document-range"
import { OrderDocumentsMenu } from "@/components/order-documents-menu"
import { LieferscheinNote } from "@/components/lieferschein-note"
import { OrderSummary } from "@/components/order-summary"
import { Button } from "@/components/ui/button"
import { aboSubscriberId } from "@/lib/abo-cabinet"
import { blockedOrderDays, closureRows, readClosureStore } from "@/lib/bakery-closures"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import {
  catalogRolls,
  formatPortalDay,
  openOrderBakeries,
  portalLieferscheine,
  portalNote,
  portalSlipNumber,
  portalSubscriber,
} from "@/lib/b2b-portals"
import { readAllDriverCorrections, slipChanges } from "@/lib/driver-corrections"
import { subscriptionStopId } from "@/lib/route-stops"

export const metadata: Metadata = {
  title: "Lieferscheine",
}

export default function AboLieferscheinePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ from?: string }>
}) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-2xl px-4 py-8">Lieferscheine werden geladen…</main>}>
      <AboLieferscheineBody params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function AboLieferscheineBody({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ from?: string }>
}) {
  await connection()
  const { token } = await params
  const { from } = await searchParams
  const subscriberId = aboSubscriberId(token)
  if (!subscriberId) notFound()
  if (!(await portalSessionMatches(subscriberId))) {
    redirect(`/order/login?next=${encodeURIComponent(token)}`)
  }

  const subscriber = await portalSubscriber(subscriberId)
  if (!subscriber || subscriber.segment !== "b2c") notFound()

  const [rolls, notes, correctionDays] = await Promise.all([
    catalogRolls(),
    portalLieferscheine(subscriberId),
    readAllDriverCorrections(),
  ])
  const closures = await readClosureStore()
  const slipDays = notes.map((note) => note.day)
  const editable = new Set<string>()
  for (const note of notes) {
    if ((await openOrderBakeries(note.day, note.subscriberId)).length > 0) editable.add(note.day)
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl items-start gap-8 px-4 py-8 print:block print:max-w-none print:gap-0 print:px-0 print:py-0">
      <OrderDocumentsMenu token={token} base="/abo" current="lieferscheine" />
      <div className="flex min-w-0 flex-1 flex-col gap-6 overflow-x-hidden">
      <div className="flex w-full min-w-0 flex-col gap-3 print:hidden">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Alle Lieferscheine</h1>
          <p className="text-sm text-muted-foreground">{subscriber.name}</p>
        </div>
        <OrderSummary token={token} from={from} base="/abo" />
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        {notes.length === 0 ? (
          <p className="rounded-xl bg-card px-4 py-5 ring-1 ring-foreground/10">Noch keine Lieferscheine gesendet.</p>
        ) : (
          <DocumentRange
            label="Alle Lieferscheine herunterladen"
            marked={slipDays}
            emptyLabel="In diesem Zeitraum gibt es keine Lieferscheine."
            closures={closureRows(closures)}
            blocked={blockedOrderDays(closures)}
          >
            {notes.map((note) => {
              const driverRows = correctionDays[note.day]?.[subscriptionStopId(note.subscriberId, note.day)]
              return (
                <div key={`${note.day}-${note.subscriberId}`} data-range-from={note.day} data-range-to={note.day} className="flex flex-col gap-3">
                  <LieferscheinNote
                    number={portalSlipNumber(note.subscriberId, note.day, slipDays)}
                    customerName={subscriber.name}
                    address={note.address || subscriber.address}
                    dayLabel={formatPortalDay(note.day)}
                    lines={portalNote(rolls, note.lines)}
                    changes={slipChanges(driverRows, note.lines, "main")}
                    versions={note.versions}
                  />
                  {editable.has(note.day) ? (
                    <Button
                      className="h-12 text-base print:hidden"
                      render={<Link href={`/abo/${token}?date=${note.day}#top`} />}
                    >
                      Lieferschein ändern
                    </Button>
                  ) : null}
                </div>
              )
            })}
          </DocumentRange>
        )}
      </div>
      </div>
    </main>
  )
}
