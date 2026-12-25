import type { Metadata } from "next"
import { connection } from "next/server"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"

import { B2bAddressOrders } from "@/components/b2b-address-orders"
import { B2bOrderForm } from "@/components/b2b-order-form"
import { PauseRangeCalendar } from "@/components/pause-range-calendar"
import { LieferscheinNote } from "@/components/lieferschein-note"
import { OrderDocumentsMenu } from "@/components/order-documents-menu"
import { PortalTour } from "@/components/portal-tour"
import { OrderWhatsApp } from "@/components/order-whatsapp"
import { OrderCalendar } from "@/components/order-calendar"
import { TourProgress } from "@/components/tour-progress"
import { orderWhatsAppHref } from "@/lib/order-whatsapp"
import { tourProgress, tourProgressText } from "@/lib/tour-progress"
import { lineBakery, ORDER_BAKERIES } from "@/lib/delivery-bakeries"
import { blockedOrderDays, readClosureStore } from "@/lib/bakery-closures"
import { readDriverCorrections, slipChanges } from "@/lib/driver-corrections"
import { daysInPauses, dayIsPaused } from "@/lib/subscription-pause"
import { LANDHAUS_SUBSCRIBER_ID, orderChangeIsLate, splitPrintedOrder } from "@/lib/order-changes"
import { subscriptionStopId } from "@/lib/route-stops"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import { invoiceRecipientName, readClientBilling } from "@/lib/client-billing"
import { customerOrderShell } from "@/lib/customer-order-layout"
import { addDays, todayInBerlin } from "@/lib/delivery-date"
import {
  chosenPortalOrderDay,
  formatPortalDay,
  portalSlipNumber,
  portalAddressOrders,
  portalByToken,
  portalClosedMessage,
  portalDayClosed,
  portalDayOrder,
  portalLieferscheine,
  portalOrderBounds,
  portalOrderHint,
  catalogRolls,
  openOrderBakeries,
  bakeryClosedText,
  portalSavedQuantities,
  portalSavedSlices,
  portalSubscriber,
} from "@/lib/b2b-portals"

export const metadata: Metadata = {
  title: "Bestellung",
}

function slipLine(line: { name: string; quantity: number; article?: string }) {
  const bakery = lineBakery(line)
  return { name: line.name, quantity: line.quantity, unitPrice: null, bakery: bakery || undefined }
}

function calendarViewMax(orderMax: string, blocked: string[]) {
  let last = orderMax
  for (const day of blocked) {
    if (day > last) last = day
  }
  const [year, month] = last.split("-").map(Number)
  if (!year || !month) return orderMax
  const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${last.slice(0, 7)}-${String(endDay).padStart(2, "0")}`
}

export default function B2bOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ date?: string }>
}) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-2xl px-4 py-8">Bestellung wird geladen…</main>}>
      <OrderBody params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function OrderBody({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ date?: string }>
}) {
  await connection()
  const { token } = await params
  const portal = await portalByToken(token)
  if (!portal) notFound()
  if (!(await portalSessionMatches(portal.subscriberId))) {
    redirect(`/order/login?next=${encodeURIComponent(token)}`)
  }

  const subscriber = await portalSubscriber(portal.subscriberId)
  if (!subscriber) notFound()

  const requested = (await searchParams).date
  const bounds = portalOrderBounds()
  const viewingPast = Boolean(requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested < bounds.min)
  const day = viewingPast ? requested! : await chosenPortalOrderDay(requested, portal.bakery)
  const openBakeries = viewingPast ? [] : await openOrderBakeries(day, portal.subscriberId)
  const orderOpen = openBakeries.length > 0
  const viewingNote = viewingPast || !orderOpen
  const closures = await readClosureStore()
  const [rolls, dayOrder, notes, addressOrders] = await Promise.all([
    catalogRolls(portal.subscriberId),
    portalDayOrder(portal.subscriberId, day),
    portalLieferscheine(portal.subscriberId),
    portalAddressOrders(portal.subscriberId, day),
  ])
  const correctionDay = addressOrders.length > 1 ? await readDriverCorrections(day) : null
  const versions =
    dayOrder.versions.length > 0
      ? dayOrder.versions
      : dayOrder.lines.length > 0
        ? [{ at: null, lines: dayOrder.lines.map(({ name, quantity }) => ({ name, quantity })) }]
        : []
  const lateSplit =
    portal.subscriberId === LANDHAUS_SUBSCRIBER_ID && versions.some((version) => version.at)
      ? splitPrintedOrder(day, versions)
      : null
  const noteLines = (lateSplit ? lateSplit.main : dayOrder.lines).map(slipLine)
  const noteExtras =
    lateSplit && lateSplit.additions.length > 0
      ? [{ title: "Nachbestellung", lines: lateSplit.additions.map(slipLine) }]
      : []
  const stopRows = (await readDriverCorrections(day))[subscriptionStopId(portal.subscriberId, day)]
  const driverChanges = [
    ...slipChanges(stopRows, lateSplit ? lateSplit.main : dayOrder.lines, "main"),
    ...slipChanges(stopRows, lateSplit?.additions ?? [], "add"),
  ]
  const saved = portalSavedQuantities(rolls, dayOrder.lines)
  const closedBakeries = ORDER_BAKERIES.filter((bakery) => !openBakeries.includes(bakery))
  const closedMessages = Object.fromEntries(
    closedBakeries.map((bakery) => [bakery, bakeryClosedText(bakery, day, new Date(), portal.subscriberId)]),
  )
  const orderRolls = rolls.map(({ id, name, image, group, price, sku, bakery }) => ({ id, name, image, group, price, sku, bakery }))
  const earliestNote = notes.map((note) => note.day).sort()[0]
  const viewMin = earliestNote && earliestNote < bounds.min ? `${earliestNote.slice(0, 7)}-01` : `${bounds.min.slice(0, 7)}-01`
  const ordered = notes.map((note) => note.day).filter((date) => date >= viewMin && date <= bounds.max)
  const viewMax = calendarViewMax(bounds.max, blockedOrderDays(closures))
  const slipDays = notes.map((note) => note.day)
  const slipNumber = portalSlipNumber(portal.subscriberId, day, slipDays)
  const progressIds = addressOrders.length > 0 ? addressOrders.map((stop) => stop.subscriberId) : [portal.subscriberId]
  const progressText =
    day === todayInBerlin() && !dayIsPaused(subscriber.pauses, day)
      ? tourProgressText(await tourProgress(progressIds, day))
      : ""
  const closed = []
  for (let date = viewMin; date <= viewMax; date = addDays(date, 1)) {
    if (await portalDayClosed(date, portal.bakery)) closed.push(date)
  }

  return (
    <main className={customerOrderShell}>
      <OrderDocumentsMenu
        token={token}
        whatsappHref={orderWhatsAppHref({
          number: slipNumber,
          dayLabel: formatPortalDay(day),
          name: subscriber.name,
        })}
      />
      <PortalTour kind="order" />
      <div className="flex min-w-0 w-full max-w-2xl flex-1 flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm text-muted-foreground">{portal.bakery} · Bestellung</p>
          <h1 className="break-words text-2xl font-semibold tracking-tight">{subscriber.name}</h1>
          <p className="text-sm text-muted-foreground">
            Rechnung an {invoiceRecipientName(subscriber.name, await readClientBilling(subscriber.id))}
          </p>
          <p className="break-words text-lg">{formatPortalDay(day)}</p>
          <p className="text-sm text-muted-foreground">
            {viewingNote
              ? "Für diesen Tag kann nichts mehr geändert werden. Der Lieferschein kann nur angesehen werden."
              : `${portalOrderHint(portal.bakery, day, portal.subscriberId)} Heidbüchel, Moss und Kockartz können bestellt werden. Jede Bäckerei zählt als eine Lieferung.`}
          </p>
      </div>
      <OrderWhatsApp
        href={orderWhatsAppHref({
          number: slipNumber,
          dayLabel: formatPortalDay(day),
          name: subscriber.name,
        })}
      />
      {progressText ? <TourProgress token={token} day={day} initial={progressText} /> : null}
      <OrderCalendar
        token={token}
        selected={day}
        min={bounds.min}
        max={bounds.max}
        ordered={ordered}
        closed={closed}
        paused={daysInPauses(subscriber.pauses ?? [], viewMin, viewMax)}
        viewMax={viewMax}
        viewMin={viewMin}
      />
      <PauseRangeCalendar
        pauses={subscriber.pauses ?? []}
        min={bounds.min}
        max={bounds.max}
        locale="de"
        token={token}
      />
      {dayIsPaused(subscriber.pauses, day) ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">
          Das Abo ist an diesem Tag pausiert. Es gibt keine Lieferung.
        </p>
      ) : addressOrders.length > 1 ? (
        viewingNote ? (
          addressOrders.map((stop) => {
            const rows = correctionDay?.[subscriptionStopId(stop.subscriberId, day)]
            const lines = stop.lines.map(slipLine)
            return (
              <LieferscheinNote
                key={stop.subscriberId}
                number={slipNumber}
                customerName={subscriber.name}
                address={stop.address}
                dayLabel={formatPortalDay(day)}
                lines={lines}
                changes={slipChanges(rows, stop.lines, "main")}
                versions={
                  stop.versions.length > 0
                    ? stop.versions
                    : [{ at: null, lines: stop.lines.map(({ name, quantity }) => ({ name, quantity })) }]
                }
              />
            )
          })
        ) : (
          <B2bAddressOrders
            key={day}
            token={token}
            day={day}
            dayLabel={formatPortalDay(day)}
            customerName={subscriber.name}
            rolls={orderRolls}
            deliveryPrice={subscriber.deliveryPrice}
            discountPercent={subscriber.discountPercent ?? 0}
            nachbestellungLateNow={orderChangeIsLate(day, new Date().toISOString())}
            closedBakeries={closedBakeries}
            closedMessages={closedMessages}
            initialBakery={portal.bakery}
            addresses={addressOrders.map((stop) => ({
              subscriberId: stop.subscriberId,
              address: stop.address,
              saved: portalSavedQuantities(rolls, stop.lines),
              sliced: portalSavedSlices(rolls, stop.lines),
              lieferscheinNumber: slipNumber,
              versions:
                stop.versions.length > 0
                  ? stop.versions
                  : stop.lines.length > 0
                    ? [{ at: null, lines: stop.lines.map(({ name, quantity }) => ({ name, quantity })) }]
                    : [],
            }))}
            orderOpen={orderOpen}
            closedMessage={portalClosedMessage(portal.bakery, day, portal.subscriberId)}
          />
        )
      ) : viewingNote ? (
        <LieferscheinNote
          number={slipNumber}
          customerName={subscriber.name}
          address={subscriber.address}
          dayLabel={formatPortalDay(day)}
          lines={noteLines}
          extras={noteExtras}
          changes={driverChanges}
          versions={versions}
        />
      ) : (
      <B2bOrderForm
        key={day}
        token={token}
        day={day}
        rolls={orderRolls}
        deliveryPrice={subscriber.deliveryPrice}
        discountPercent={subscriber.discountPercent ?? 0}
        standingDelivery={subscriber.deliveryDates.includes(day)}
        portalOrder
        nachbestellungLateNow={orderChangeIsLate(day, new Date().toISOString())}
        closedBakeries={closedBakeries}
        closedMessages={closedMessages}
        initialBakery={portal.bakery}
        saved={saved}
        sliced={portalSavedSlices(rolls, dayOrder.lines)}
        customerName={subscriber.name}
        address={subscriber.address}
        dayLabel={formatPortalDay(day)}
        lieferscheinNumber={slipNumber}
        versions={versions}
        separateAdditions={portal.subscriberId === LANDHAUS_SUBSCRIBER_ID}
        driverChanges={driverChanges}
        orderOpen={orderOpen}
        closedMessage={portalClosedMessage(portal.bakery, day, portal.subscriberId)}
      />
      )}
      </div>
    </main>
  )
}
