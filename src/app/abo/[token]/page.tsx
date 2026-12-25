import type { Metadata } from "next"
import { connection } from "next/server"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"

import { submitAboOrder } from "@/app/abo/[token]/actions"
import { AboRepeatProvider } from "@/components/abo-repeat"
import { B2bOrderForm } from "@/components/b2b-order-form"
import { OrderCalendar } from "@/components/order-calendar"
import { OrderDocumentsMenu } from "@/components/order-documents-menu"
import { OrderWhatsApp } from "@/components/order-whatsapp"
import { PauseRangeCalendar } from "@/components/pause-range-calendar"
import { PortalTour } from "@/components/portal-tour"
import { TourProgress } from "@/components/tour-progress"
import { aboSubscriberId } from "@/lib/abo-cabinet"
import { cabinetBakeryFor, isClientBakery } from "@/lib/cabinet-bakery"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import { invoiceRecipientName, readClientBilling } from "@/lib/client-billing"
import { customerOrderShell } from "@/lib/customer-order-layout"
import {
  aboHousehold,
  bakeryClosedText,
  catalogRolls,
  chosenPortalOrderDay,
  formatPortalDay,
  portalNote,
  openOrderBakeries,
  portalDayOrder,
  portalOrderBounds,
  portalSlipNumber,
  portalSavedQuantities,
  portalSavedSlices,
  portalSubscriber,
} from "@/lib/b2b-portals"
import { closedBakeriesOn, readClosureStore } from "@/lib/bakery-closures"
import { deliveryUnits, ORDER_BAKERIES } from "@/lib/delivery-bakeries"
import type { EveningLine } from "@/lib/evening-orders"
import { formatEuro, roundMoney } from "@/lib/invoice-math"
import { todayInBerlin } from "@/lib/delivery-date"
import { daysInPauses, dayIsPaused } from "@/lib/subscription-pause"
import { orderWhatsAppHref } from "@/lib/order-whatsapp"
import { portalDeadlineHour } from "@/lib/portal-deadline"
import { orderChangeIsLate } from "@/lib/order-changes"
import { NACHBESTELLUNG_FEE_NOTE, nachbestellungGebuehr } from "@/lib/nachbestellung-fee"
import { tourProgress, tourProgressText } from "@/lib/tour-progress"

export const metadata: Metadata = {
  title: "Mein Abo",
}

export default function AboPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ date?: string; bakery?: string }>
}) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-2xl px-4 py-8">Abo wird geladen…</main>}>
      <AboBody params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function AboBody({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ date?: string; bakery?: string }>
}) {
  await connection()
  const { token } = await params
  const subscriberId = aboSubscriberId(token)
  if (!subscriberId) notFound()
  if (!(await portalSessionMatches(subscriberId))) {
    redirect(`/order/login?next=${encodeURIComponent(token)}`)
  }
  const subscriber = await portalSubscriber(subscriberId)
  if (!subscriber || subscriber.segment !== "b2c") notFound()
  const household = await aboHousehold(subscriber.id)

  const bounds = portalOrderBounds()
  const query = await searchParams
  const requested = query.date
  const requestedOk = Boolean(requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested >= bounds.min && requested <= bounds.max)
  const viewingPast = Boolean(requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested < bounds.min)
  const nextDelivery = household.ordered.find((date) => date >= bounds.min && !dayIsPaused(household.pauses, date)) ?? ""
  const day = viewingPast
    ? requested!
    : requestedOk
      ? requested!
      : nextDelivery || (await chosenPortalOrderDay(undefined, "Kockartz"))
  const openBakeries = viewingPast ? [] : await openOrderBakeries(day, subscriber.id)
  const orderOpen = openBakeries.length > 0
  const preferredBakery = await cabinetBakeryFor(household.ids)
  const askedBakery = query.bakery ?? ""
  const chosenBakery = isClientBakery(askedBakery)
    ? askedBakery
    : preferredBakery || openBakeries[0] || "Heidbüchel"
  const closures = await readClosureStore()
  const [rolls, dayOrder] = await Promise.all([catalogRolls(), portalDayOrder(subscriber.id, day)])
  const versions =
    dayOrder.versions.length > 0
      ? dayOrder.versions
      : dayOrder.lines.length > 0
        ? [{ at: null, lines: dayOrder.lines.map(({ name, quantity }) => ({ name, quantity })) }]
        : []
  const saved = portalSavedQuantities(rolls, dayOrder.lines)
  const closedBakeries = ORDER_BAKERIES.filter((bakery) => !openBakeries.includes(bakery))
  const closedMessages = Object.fromEntries(
    closedBakeries.map((bakery) => [bakery, bakeryClosedText(bakery, day, new Date(), subscriber.id)]),
  )
  const deadlineHour = portalDeadlineHour(subscriber.id)
  const deadlineClock = deadlineHour == null ? "" : `${String(deadlineHour).padStart(2, "0")}:00`
  const orderRolls = rolls.map(({ id, name, image, group, price, sku, bakery }) => ({ id, name, image, group, price, sku, bakery }))
  const progressText =
    day === todayInBerlin() && !dayIsPaused(household.pauses, day)
      ? tourProgressText(await tourProgress(household.ids, day))
      : ""
  const viewMin = `${bounds.min.slice(0, 7)}-01`
  const viewMax = bounds.max
  const closed: string[] = []
  for (let date = viewMin; date <= viewMax; date = addOne(date)) {
    if (date < bounds.min) continue
    const shut = closedBakeriesOn(date, closures)
    if (shut.has("H") && shut.has("M") && shut.has("K")) closed.push(date)
  }

  return (
    <main className={customerOrderShell}>
      <OrderDocumentsMenu
        token={token}
        base="/abo"
        whatsappHref={orderWhatsAppHref({
          number: portalSlipNumber(subscriber.id, day),
          dayLabel: formatPortalDay(day),
          name: subscriber.name,
        })}
      />
      <PortalTour kind="abo" />
      <div className="flex min-w-0 w-full max-w-2xl flex-1 flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-1">
          <img src="/brand/brotli.png" alt="Brötli" className="h-12 w-auto self-start" />
          <p className="mt-4 text-sm text-muted-foreground">Mein Abo</p>
          <h1 className="break-words text-2xl font-semibold tracking-tight">{subscriber.name}</h1>
          {subscriber.address ? <p>{subscriber.address}</p> : null}
          <p className="text-sm text-muted-foreground">
            Rechnung an {invoiceRecipientName(subscriber.name, await readClientBilling(subscriber.id))}
          </p>
          <p className="text-lg">{formatPortalDay(day)}</p>
          <p className="text-sm text-muted-foreground">
            {orderOpen
              ? "Wählen Sie eine Bäckerei. Es erscheinen nur deren Waren. Zwei oder drei Bäckereien kosten die Lieferung zwei- oder dreimal."
              : "Für diesen Tag kann nichts mehr geändert werden."}
          </p>
          {deadlineClock ? (
            <p className="text-sm">
              Sie können die Bestellung bis {deadlineClock} Uhr am Tag vor der Lieferung aufgeben oder ändern.
            </p>
          ) : null}
      </div>
      <OrderWhatsApp
        href={orderWhatsAppHref({
          number: portalSlipNumber(subscriber.id, day),
          dayLabel: formatPortalDay(day),
          name: subscriber.name,
        })}
      />
      {dayOrder.lines.length > 0 ? (
        <section className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
          <h2 className="font-medium">An diesem Tag</h2>
          <ul className="mt-2 text-sm">
            <DayLines
              rolls={rolls}
              lines={dayOrder.lines}
              deliveryPrice={household.deliveryPrice[dayOrder.subscriberId] ?? subscriber.deliveryPrice}
              gebuehr={aboNachbestellungFee(day, versions, subscriber.deliveryDates)}
            />
          </ul>
        </section>
      ) : null}
      {progressText ? <TourProgress token={token} day={day} initial={progressText} /> : null}
      <AboRepeatProvider day={day} min={bounds.min} max={bounds.max}>
      <OrderCalendar
        token={token}
        selected={day}
        min={bounds.min}
        max={bounds.max}
        ordered={household.ordered}
        closed={closed}
        paused={daysInPauses(household.pauses, viewMin, viewMax)}
        viewMax={viewMax}
        viewMin={viewMin}
        basePath="/abo"
      />
      <PauseRangeCalendar pauses={household.pauses} min={bounds.min} max={bounds.max} locale="de" token={token} />
      {dayIsPaused(household.pauses, day) ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">
          Das Abo ist an diesem Tag pausiert. Es gibt keine Lieferung.
        </p>
      ) : viewingPast || !orderOpen ? (
        <ul className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
          {dayOrder.lines.length === 0 ? <li>Für diesen Tag liegt keine Bestellung.</li> : (
            <DayLines
              rolls={rolls}
              lines={dayOrder.lines}
              deliveryPrice={household.deliveryPrice[dayOrder.subscriberId] ?? subscriber.deliveryPrice}
              gebuehr={aboNachbestellungFee(day, versions, subscriber.deliveryDates)}
            />
          )}
        </ul>
      ) : (
        <B2bOrderForm
          key={day}
          token={token}
          day={day}
          rolls={orderRolls}
          saved={saved}
          sliced={portalSavedSlices(rolls, dayOrder.lines)}
          customerName={subscriber.name}
          address={subscriber.address}
          dayLabel={formatPortalDay(day)}
          lieferscheinNumber={null}
          versions={versions}
          orderOpen={orderOpen}
          closedMessage="Für diesen Tag kann nichts mehr geändert werden."
          deliveryPrice={household.deliveryPrice[dayOrder.subscriberId] ?? subscriber.deliveryPrice}
          standingDelivery={subscriber.deliveryDates.includes(day)}
          portalOrder={false}
          nachbestellungLateNow={orderChangeIsLate(day, new Date().toISOString())}
          discountPercent={subscriber.discountPercent ?? 0}
          closedBakeries={closedBakeries}
          closedMessages={closedMessages}
          initialBakery={chosenBakery}
          keepBakery
          submitAction={submitAboOrder}
          repeatOrder
        />
      )}
      </AboRepeatProvider>
      </div>
    </main>
  )
}

function DayLines({
  rolls,
  lines,
  deliveryPrice,
  gebuehr = 0,
}: {
  rolls: Awaited<ReturnType<typeof catalogRolls>>
  lines: EveningLine[]
  deliveryPrice: number | null
  gebuehr?: number
}) {
  const priced = portalNote(rolls, lines)
  const units = deliveryUnits(lines)
  const delivery = typeof deliveryPrice === "number" && units > 0 ? roundMoney(deliveryPrice * units) : null
  return (
    <>
      {priced.map((product) => {
        const amount = product.unitPrice == null ? null : roundMoney(product.unitPrice * product.quantity)
        return (
          <li key={`${product.bakery ?? ""}-${product.name}`} className="flex justify-between gap-3">
            <span>
              {product.name} × {product.quantity}
            </span>
            {amount != null ? <span className="tabular-nums">{formatEuro(amount)}</span> : null}
          </li>
        )
      })}
      {delivery != null ? (
        <li className="mt-1 flex justify-between gap-3 border-t pt-1">
          <span>Lieferkosten{units > 1 ? ` ${units} × ${formatEuro(deliveryPrice as number)}` : ""}</span>
          <span className="tabular-nums">{formatEuro(delivery)}</span>
        </li>
      ) : null}
      {gebuehr > 0 ? (
        <>
          <li className="flex justify-between gap-3">
            <span>Gebühr</span>
            <span className="tabular-nums">{formatEuro(gebuehr)}</span>
          </li>
          <li className="text-sm text-muted-foreground">{NACHBESTELLUNG_FEE_NOTE}</li>
        </>
      ) : null}
    </>
  )
}

function aboNachbestellungFee(
  day: string,
  versions: { at: string | null }[],
  deliveryDates: string[],
) {
  return nachbestellungGebuehr({
    hasLines: versions.length > 0,
    late: versions.some((version) => Boolean(version.at && orderChangeIsLate(day, version.at))),
    extraDay: !deliveryDates.includes(day),
    portalOrder: false,
  })
}

function addOne(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  const date = new Date(Date.UTC(year, month - 1, day + 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`
}
