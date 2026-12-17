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
import { blockedOrderDays, closureRows, readClosureStore } from "@/lib/bakery-closures"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import { readAllDriverCorrections, slipChanges } from "@/lib/driver-corrections"
import { lineBakery } from "@/lib/delivery-bakeries"
import { clientOrderStillOpen, LANDHAUS_SUBSCRIBER_ID, splitPrintedOrder } from "@/lib/order-changes"
import { subscriptionStopId } from "@/lib/route-stops"
import {
  formatPortalDay,
  portalByToken,
  portalLieferscheine,
  portalNote,
  portalOrderDayAllowed,
  portalRolls,
  portalSlipNumber,
  portalSubscriber,
} from "@/lib/b2b-portals"

export const metadata: Metadata = {
  title: "Lieferscheine",
}

export default function LieferscheinePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ from?: string }>
}) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-2xl px-4 py-8">Lieferscheine werden geladen…</main>}>
      <LieferscheineBody params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function LieferscheineBody({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ from?: string }>
}) {
  await connection()
  const { token } = await params
  const { from } = await searchParams
  const portal = await portalByToken(token)
  if (!portal) notFound()
  if (!(await portalSessionMatches(portal.subscriberId))) {
    redirect(`/order/login?next=${encodeURIComponent(token)}`)
  }

  const subscriber = await portalSubscriber(portal.subscriberId)
  if (!subscriber) notFound()

  const [rolls, notes, correctionDays] = await Promise.all([
    portalRolls(portal.bakery, portal.subscriberId),
    portalLieferscheine(portal.subscriberId),
    readAllDriverCorrections(),
  ])
  const closures = await readClosureStore()
  const slipDays = notes.map((note) => note.day)
  const editable = new Set<string>()
  for (const note of notes) {
    if (
      (await portalOrderDayAllowed(note.day, portal.bakery)) &&
      clientOrderStillOpen(portal.bakery, note.day, new Date(), portal.subscriberId)
    ) {
      editable.add(note.day)
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl items-start gap-8 px-4 py-8 print:block print:max-w-none print:gap-0 print:px-0 print:py-0">
      <OrderDocumentsMenu token={token} current="lieferscheine" />
      <div className="flex min-w-0 flex-1 flex-col gap-6 overflow-x-hidden">
      <div className="flex w-full min-w-0 flex-col gap-3 print:hidden">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Alle Lieferscheine</h1>
          <p className="text-sm text-muted-foreground">{subscriber.name}</p>
        </div>
        <OrderSummary token={token} from={from} />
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
          bakery={portal.bakery === "Moss" ? "M" : portal.bakery === "Heidbüchel" ? "H" : "K"}
        >
          {notes.map((note) => {
            const late =
              portal.subscriberId === LANDHAUS_SUBSCRIBER_ID && note.versions.some((version) => version.at)
                ? splitPrintedOrder(note.day, note.versions)
                : null
            const driverRows = correctionDays[note.day]?.[subscriptionStopId(note.subscriberId, note.day)]
            const changes = [
              ...slipChanges(driverRows, late ? late.main : note.lines, "main"),
              ...slipChanges(driverRows, late ? late.additions : [], "add"),
            ]
            return (
            <div key={`${note.day}-${note.subscriberId}`} data-range-from={note.day} data-range-to={note.day} className="flex flex-col gap-3">
              <LieferscheinNote
                number={portalSlipNumber(note.subscriberId, note.day, slipDays)}
                customerName={subscriber.name}
                address={note.address || subscriber.address}
                dayLabel={formatPortalDay(note.day)}
                lines={portalNote(rolls, late ? late.main : note.lines)}
                extras={
                  late && late.additions.length > 0
                    ? [{
                        title: "Nachbestellung",
                        lines: late.additions.map((line) => {
                          const bakery = lineBakery(line)
                          return { name: line.name, quantity: line.quantity, bakery: bakery || undefined }
                        }),
                      }]
                    : []
                }
                changes={changes}
                versions={note.versions}
              />
              {editable.has(note.day) ? (
                <Button
                  className="h-12 text-base print:hidden"
                  render={<Link href={`/order/${token}?date=${note.day}#top`} />}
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
