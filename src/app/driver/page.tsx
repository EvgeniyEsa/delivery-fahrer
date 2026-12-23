import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { listBakeryNotes } from "@/lib/bakery-notes"
import { listDeliveryProofs } from "@/lib/delivery-proof"
import { listPostalTickets } from "@/lib/postal-ticket-store"
import { readDriverHome } from "@/lib/driver-home"
import { DriverDays } from "@/components/driver-days"
import { DriverHeader } from "@/components/driver-header"
import { DriverMorning, RememberDriverStart } from "@/components/driver-morning"
import { DriverList, formatEuro, tipTotal } from "@/components/driver-list"
import { DriverShell } from "@/components/driver-shell"
import { DriverDaySwitch } from "@/components/driver-day-switch"
import {
  addDays,
  clampDriverDay,
  driverDayBounds,
  formatDriverDay,
  todayInBerlin,
} from "@/lib/delivery-date"
import { requireDriverSession } from "@/lib/driver-auth"
import { driverBonusesOpen, driverDayFollowsRequest } from "@/lib/driver-calendar"
import { holdDayForHome } from "@/lib/home-leg"
import { driverWorksOn, readDriverDays } from "@/lib/driver-days"
import { listDriverStops, type DriverItem, type DriverStop } from "@/lib/driver-stops"
import { readDriverCorrections } from "@/lib/driver-corrections"
import { readDriverPay, readDriverPayWithFuel } from "@/lib/driver-pay"
import { driverDayPay, driverHistory, driveMinutes, moneyBonusTotal, wageFor, type DriverDayStat } from "@/lib/driver-pay-math"
import { spanStamps } from "@/lib/driver-time"
import { driverPhrase } from "@/lib/driver-phrases"
import { readDriverPrefs } from "@/lib/driver-prefs-server"
import { omitHiddenPrinten, readHiddenPrinten } from "@/lib/printen-hidden"
import { ledgerStock, listLedgerEntries } from "@/lib/printen-ledger"
import { applyPrintenNames, printenDisplayName, readPrintenNames } from "@/lib/printen-names"
import { readPrintenDayOrder } from "@/lib/printen-day-orders"
import { printenBakeryPieces, printenOrderLines, printenPickup } from "@/lib/printen-pickup"
import { driverShelf, readBasketCharge, readBasketLines } from "@/lib/driver-basket"
import { quoteBasket, type BasketPick, type BasketProduct } from "@/lib/driver-basket-math"
import { listProducts } from "@/lib/products"
import { morningGreeting, morningQuote, punctualPoints } from "@/lib/driver-morning"

export const metadata: Metadata = {
  title: "Fahrer",
}

export default function DriverPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string | string[]; error?: string | string[]; look?: string | string[] }>
}) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 py-5">
      <Suspense fallback={<DriverShell />}>
        <DriverToday searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function DriverToday({
  searchParams,
}: {
  searchParams: Promise<{ day?: string | string[]; error?: string | string[]; look?: string | string[] }>
}) {
  await connection()
  await requireDriverSession()
  const today = todayInBerlin()
  const { lang, locale } = await readDriverPrefs()
  const params = await searchParams
  const requested = Array.isArray(params.day) ? params.day[0] : params.day
  const reportedError = Array.isArray(params.error) ? params.error[0] : params.error
  const lookingBack = (Array.isArray(params.look) ? params.look[0] : params.look) === "1"
  const picked = clampDriverDay(requested, today)
  const { min, max } = driverDayBounds(today)

  try {
    const availability = await readDriverDays()
    const works = (day: string) => driverWorksOn(day, availability)
    const stay = driverDayFollowsRequest(requested, lookingBack)
    const visible = stay
      ? { day: picked, working: works(picked), stops: [] as Awaited<ReturnType<typeof listDriverStops>> }
      : await visibleDriverDay(picked, max, true, works)
    const day = visible.day
    const [stops, notes, tickets, home, printenMissing, corrections, pay, savedBasket, basketCharge] = await Promise.all([
      stay && visible.working
        ? listDriverStops(day, { includePostal: true })
        : Promise.resolve(visible.stops),
      listBakeryNotes(day),
      listPostalTickets(day),
      readDriverHome(),
      printenToCollect(day),
      readDriverCorrections(day),
      readDriverPayWithFuel(),
      readBasketLines(day),
      readBasketCharge(day),
    ])
    visible.stops = stops
    const proofs = await listDeliveryProofs(stops.map((stop) => stop.id))
    const workedDays = [...Object.keys(pay.days), ...Object.keys(pay.starts)]
    const bonusesOpen = driverBonusesOpen(availability, workedDays, today)
    const dayPay = driverDayPay(pay, day, bonusesOpen)
    const editableBasket = day === addDays(today, 1)
    let basketItems: BasketProduct[] = []
    if (savedBasket.length > 0) {
      try {
        basketItems = driverShelf(await listProducts())
      } catch {
        basketItems = []
      }
    }
    const now = new Date()
    const body = (
      <>
        <DriverHeader
          day={day}
          home={home}
          today={day === today}
          tipAmount={formatEuro(tipTotal(visible.stops.filter((stop) => !stop.postal)))}
          settingsOpen={reportedError === "home"}
          stops={visible.stops
            .filter((stop) => !stop.postal)
            .map((stop) => ({ id: stop.id, deliveredAt: stop.deliveredAt }))}
          startedAt={pay.starts[day]?.at ?? null}
          untilAt={pay.starts[day]?.until ?? null}
          bonuses={dayPay.bonuses}
          points={dayPay.points}
          history={await dayHistory(today, day, visible.stops, pay, basketCharge, bonusesOpen)}
        />
        <DriverDays
          today={today}
          dates={availability.dates}
          chosen={availability.chosen}
          committed={availability.committedOn != null}
          bonusesOpen={bonusesOpen}
          locale={locale}
          title={driverPhrase(lang, "workDays")}
          hint={driverPhrase(lang, "workDaysHint")}
          pendingHint={driverPhrase(lang, "workDaysPending")}
          draftHint={driverPhrase(lang, "workDaysDraft")}
          missedHint={driverPhrase(lang, "workDaysMissed")}
        />
        {visible.working ? null : (
          <>
            <div data-driver-chrome="" className="flex items-center gap-2">
              <DriverDaySwitch
                href={day > min ? `/driver?day=${addDays(day, -1)}&look=1` : null}
                label={driverPhrase(lang, "back")}
                direction="back"
              />
              <p className="min-w-0 flex-1 text-center text-base font-semibold">
                {formatDriverDay(day, locale)}
              </p>
              <DriverDaySwitch
                href={day < max ? `/driver?day=${addDays(day, 1)}` : null}
                label={driverPhrase(lang, "forward")}
                direction="forward"
              />
            </div>
            <p data-driver-chrome="" className="rounded-2xl bg-card px-4 py-6 text-center text-base ring-1 ring-foreground/10">
              {driverPhrase(lang, "workDaysOff")}
            </p>
          </>
        )}
        {pay.starts[day] ? <RememberDriverStart day={day} /> : null}
        {visible.working ? (
        <DriverList
          key={day}
          day={day}
          dayLabel={formatDriverDay(day, locale)}
          stops={withSelfStop(
            visible.stops,
            selfReminder(
              day,
              basketItems,
              savedBasket,
              driverPhrase(lang, "basketSelf"),
              driverPhrase(lang, "basketSelfHint"),
            ),
          )}
          notes={notes}
          proofs={proofs}
          tickets={tickets}
          home={home}
          previousHref={day > min ? `/driver?day=${addDays(day, -1)}&look=1` : null}
          nextHref={day < max ? `/driver?day=${addDays(day, 1)}` : null}
          printenMissing={printenMissing}
          corrections={corrections}
          pay={dayPay}
          basket={{
            editable: editableBasket,
            items: basketItems,
            saved: savedBasket,
            charge: basketCharge,
          }}
          basketCharge={basketCharge}
          past={day < today}
          startedAt={pay.starts[day]?.at ?? null}
          untilAt={pay.starts[day]?.until ?? null}
          error={
            reportedError === "save"
              ? driverPhrase(lang, "timeFailed")
              : reportedError === "home"
                ? driverPhrase(lang, "addressNotFound")
                : null
          }
        />
        ) : null}
      </>
    )
    if (visible.working && day === today && !pay.starts[today]) {
      return (
        <DriverMorning
          greeting={morningGreeting(now)}
          quote={morningQuote(today)}
          onTime={punctualPoints(now) === 1}
        >
          {body}
        </DriverMorning>
      )
    }
    return body
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : driverPhrase(lang, "ordersFailed")
    return (
      <p className="rounded-xl bg-destructive/10 px-4 py-3 text-base text-destructive">
        {message}
      </p>
    )
  }
}

async function visibleDriverDay(
  start: string,
  max: string,
  advance: boolean,
  works: (day: string) => boolean,
) {
  const working = works(start)
  const stops = working ? await listDriverStops(start, { includePostal: true }) : []
  if (!advance || !working) return { day: start, stops, working }
  if (!customersFinished(stops)) return { day: start, stops, working: true }
  const shiftSettled = Boolean((await readDriverPay()).days[start])
  if (holdDayForHome(true, shiftSettled)) return { day: start, stops, working: true }
  let cursor = start
  while (cursor < max) {
    cursor = addDays(cursor, 1)
    if (!works(cursor)) continue
    const next = await listDriverStops(cursor, { includePostal: true })
    if (hasUndeliveredCustomers(next)) return { day: cursor, stops: next, working: true }
  }
  return { day: start, stops, working: true }
}

async function dayHistory(
  today: string,
  day: string,
  stops: DriverStop[],
  pay: Awaited<ReturnType<typeof readDriverPay>>,
  basketCharge: number,
  bonusesOpen: boolean,
) {
  const yesterday = addDays(today, -1)
  const rows: DriverDayStat[] = []
  const current = liveDayStat(day, stops, pay, basketCharge, bonusesOpen)
  if (current) rows.push(current)
  if (day !== yesterday && !pay.days[yesterday]) {
    try {
      const earlier = liveDayStat(yesterday, await listDriverStops(yesterday), pay, 0, bonusesOpen)
      if (earlier) rows.push(earlier)
    } catch {
      // Saved days still show.
    }
  }
  return driverHistory(pay, rows)
}

function liveDayStat(
  day: string,
  stops: DriverStop[],
  pay: Awaited<ReturnType<typeof readDriverPay>>,
  basketCharge: number,
  bonusesOpen: boolean,
): DriverDayStat | null {
  const driving = stops.filter((stop) => !stop.postal)
  const customers = driving.filter((stop) => !stop.id.startsWith("pick:"))
  if (!customers.some(stopDone)) return null
  const stamps = spanStamps(
    driving.flatMap((stop) => (stop.deliveredAt ? [stop.deliveredAt] : [])),
    pay.starts[day],
  )
  const tips = tipTotal(driving)
  const settled = pay.days[day]
  const minutes = settled && settled.minutes > 0 ? settled.minutes : driveMinutes(stamps)
  const bonuses = bonusesOpen ? moneyBonusTotal(pay.bonuses.filter((bonus) => bonus.day === day)) : 0
  const earned =
    settled?.earned ??
    Math.max(0, Math.round(((wageFor(minutes, pay.hourlyRate) ?? 0) + tips + bonuses - basketCharge) * 100) / 100)
  return { day, minutes, earned, tips: settled?.tips ?? tips }
}

function customersFinished(stops: DriverStop[]) {
  const customers = stops.filter((stop) => !stop.postal && !stop.id.startsWith("pick:"))
  return customers.length > 0 && customers.every(stopDone)
}

function hasUndeliveredCustomers(stops: DriverStop[]) {
  return stops.some((stop) => !stop.postal && !stop.id.startsWith("pick:") && !stopDone(stop))
}

function stopDone(stop: DriverStop) {
  return Boolean(stop.deliveredAt) || (stop.canComplete && stop.status === "delivered")
}

async function printenToCollect(day: string) {
  try {
    const names = await readPrintenNames()
    const stock = applyPrintenNames(ledgerStock(await listLedgerEntries()), names)
    const visible = omitHiddenPrinten(stock, await readHiddenPrinten())
    const order = await readPrintenDayOrder(day)
    const ordered = order?.lines.map((line) => ({ ...line, item: printenDisplayName(line.party, line.item, names) }))
    const lines = ordered ? printenOrderLines(stock, ordered) : printenPickup(visible)
    return printenBakeryPieces(lines)
  } catch {
    return 0
  }
}

function selfReminder(
  day: string,
  shelf: BasketProduct[],
  saved: BasketPick[],
  customer: string,
  address: string,
): DriverStop | null {
  const quote = quoteBasket(saved, shelf)
  if (quote.lines.length === 0) return null
  const items: DriverItem[] = quote.lines.map((line) => ({
    name: line.name,
    quantity: line.quantity,
    image: "",
    bakery: line.bakery,
    article: line.sku,
  }))
  return {
    id: `self:${day}`,
    number: "",
    customer,
    phone: "",
    address,
    latitude: null,
    longitude: null,
    summary: "",
    note: "",
    status: "pending",
    deliveredAt: null,
    canComplete: false,
    bakery: "",
    items,
    deliveryPrice: null,
  }
}

function withSelfStop(stops: DriverStop[], mine: DriverStop | null) {
  if (!mine) return stops
  return [mine, ...stops.filter((stop) => !stop.id.startsWith("self:"))]
}

