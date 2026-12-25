import { Fragment, type CSSProperties } from "react"
import Link from "next/link"
import { ChevronDown } from "lucide-react"

import { BakeryNoteCamera } from "@/components/bakery-note-camera"
import { DeliveryProofCamera } from "@/components/delivery-proof-camera"
import { DriverOnboard } from "@/components/driver-onboard"
import type { DeliveryProof } from "@/lib/delivery-proof"
import { PostalTicketButton } from "@/components/postal-ticket-button"
import { DriverCollectCards, DriverCustomerGoods } from "@/components/driver-customer-goods"
import { DriverStopMap } from "@/components/driver-stop-map"
import { DriverStopStack } from "@/components/driver-stop-stack"
import { MapGo } from "@/components/map-go"
import type { BakeryNote } from "@/lib/bakery-notes"
import { CollectedGoods, CustomerStopActions, PackedLine, PackingStart } from "@/components/collected-goods"
import { DeliveredTime } from "@/components/confirm-stop-button"
import { TourSync } from "@/components/tour-sync"
import { DriverTourCacheSave } from "@/components/driver-tour-cache-save"
import { StableDetails } from "@/components/stable-details"
import { DriverFinishProvider, FinishBody, FinishStatus, HomeLeg } from "@/components/driver-cheer"
import { DriverCorrectionScope } from "@/components/driver-line-correct"
import { DriverSearch } from "@/components/driver-search"
import { DriverOverview } from "@/components/driver-overview"
import { DriverPhoto } from "@/components/driver-photo"
import type { RouteMapPoint } from "@/components/route-map"
import { DriverDaySwitch } from "@/components/driver-day-switch"
import { formatDriverClock, formatDriverTime } from "@/lib/delivery-date"
import { driverPhrase, type PhraseKey } from "@/lib/driver-phrases"
import { readDriverPrefs } from "@/lib/driver-prefs-server"
import type { DriverHome } from "@/lib/driver-home"
import { driverItemKey, type DayCorrections } from "@/lib/driver-corrections"
import { driveMinutes, moneyBonusTotal, wageFor, type DriverDayPay } from "@/lib/driver-pay-math"
import { spanStamps } from "@/lib/driver-time"
import type { DriverItem, DriverStop } from "@/lib/driver-stops"
import { bakeryCardFill } from "@/lib/bakery-card-fill"
import { eggPickupKey, requiredPickupKeys } from "@/lib/bakery-pickup"
import { isEggName } from "@/lib/product-article"
import { BAKERY_COLOR, replacementNames, type DriverBakery } from "@/lib/product-photos"
import { listProducts } from "@/lib/products"
import { productSearchKey } from "@/lib/product-search"
import { storedDrivingPath } from "@/lib/road-cache"
import { DriverBasket } from "@/components/driver-basket"
import type { BasketPick, BasketProduct } from "@/lib/driver-basket-math"
import type { RouteStop } from "@/lib/routing"
import { cn } from "cn"

const BAKERY = "Wolferskaul 4, 52078 Aachen"

type DriverText = (key: PhraseKey, vars?: Record<string, string | number>) => string

export async function DriverList({
  day,
  dayLabel,
  stops,
  notes,
  proofs,
  tickets,
  home,
  previousHref,
  nextHref,
  printenMissing,
  corrections,
  pay,
  error,
  basket,
  basketCharge,
  past,
  startedAt,
  untilAt,
}: {
  day: string
  dayLabel: string
  stops: DriverStop[]
  notes: BakeryNote[]
  proofs: Record<string, DeliveryProof>
  tickets: Record<string, string>
  home: DriverHome
  previousHref: string | null
  nextHref: string | null
  printenMissing: number
  corrections: DayCorrections
  pay: DriverDayPay
  error: string | null
  basket: { editable: boolean; items: BasketProduct[]; saved: BasketPick[]; charge: number }
  basketCharge: number
  past: boolean
  startedAt: string | null
  untilAt: string | null
}) {
  const { lang, locale } = await readDriverPrefs()
  const names = await bakeryNames()
  const text: DriverText = (key, vars) => driverPhrase(lang, key, vars)
  const routeStops = stops.filter((stop) => !stop.postal)
  const postalStops = stops.filter((stop) => stop.postal)
  const listed = routeStops.filter((stop) => !isSelf(stop))
  const driveStops = listed.filter((stop) => !isDone(stop))
  const remaining = driveStops.length
  const review = past ? pastDayReview(listed, startedAt, untilAt, pay, basketCharge) : null
  const points = routePoints(driveStops.length > 0 ? driveStops : listed, home, text)
  const path = await roadPath(points)

  return (
    <DriverCorrectionScope day={day} initial={corrections} names={names}>
    <DriverFinishProvider
      day={day}
      review={past}
      tips={tipTotal(routeStops)}
      pay={pay}
      basketCharge={basketCharge}
      home={home}
      startedAt={startedAt}
      untilAt={untilAt}
      stops={listed.map((stop) => ({
        id: stop.id,
        done: isDone(stop),
        deliveredAt: stop.deliveredAt,
      }))}
    >
    <div className="flex flex-col gap-4">
      <div data-driver-chrome="" className="flex items-center gap-2">
        <DriverDaySwitch href={previousHref} direction="back" label={text("back")} />
        <div className="min-w-0 flex-1 text-center">
          <p className="text-base font-semibold leading-tight">{dayLabel}</p>
          {review && review.delivered === review.customers && review.customers > 0 ? null : (
            <FinishStatus>
              <p className="text-sm text-muted-foreground">
                {listed.length === 0 ? text("noStopsShort") : text("remaining", { left: remaining, total: listed.length })}
              </p>
            </FinishStatus>
          )}
        </div>
        <DriverDaySwitch href={nextHref} direction="forward" label={text("forward")} />
      </div>
      {review ? (
        <div data-driver-chrome="">
          <PastDayCard review={review} locale={locale} text={text} />
        </div>
      ) : null}
      <div data-driver-chrome="">
        <TourSync day={day} />
        <DriverTourCacheSave
          day={day}
          stops={stops.map((stop) => ({ id: stop.id, customer: stop.customer, address: stop.address }))}
        />
      </div>
      <FinishBody>
      <div data-driver-chrome="">
        <DriverBasket day={day} editable={basket.editable} items={basket.items} saved={basket.saved} charge={basket.charge} />
      </div>
      <div data-driver-chrome="">
        <PrintenButton missing={printenMissing} day={day} text={text} />
      </div>
      {path.length > 1 ? (
        <div data-driver-chrome="">
          <DriverOverview points={points} path={path} />
        </div>
      ) : null}
      {error ? (
        <p data-driver-chrome="" className="rounded-xl bg-destructive/10 px-4 py-3 text-base text-destructive">{error}</p>
      ) : null}
      {routeStops.length === 0 && postalStops.length === 0 ? (
        <>
          <DriverOnboard empty />
          <p data-driver-chrome="" className="rounded-2xl bg-card px-4 py-8 text-center text-lg ring-1 ring-foreground/10">
            {text("noStops")}
          </p>
        </>
      ) : (
        <CollectedGoods
          day={day}
          pending={pendingByBakery(listed)}
          photographed={[...new Set(notes.map((note) => note.bakery))]}
          route={listed.map((stop) => ({
            id: stop.id,
            pickup: isPickup(stop) && stop.bakery ? stop.bakery : "",
            latitude: stop.latitude,
            longitude: stop.longitude,
            done: isDone(stop),
          }))}
        >
        <div data-driver-chrome="">
          <PackingStart />
        </div>
        <DriverOnboard />
        <DriverSearch>
        <DriverCollectCards />
        <ul data-driver-stops="" className="flex flex-col gap-1">
          {postalStops.map((stop) => (
            <li key={stop.id} data-driver-stop-row="">
              <article className="rounded-lg bg-[#FFCC00] px-3 py-2 text-neutral-950 ring-1 ring-black/10">
                <p className="text-xs font-semibold uppercase tracking-wide">{text("postal")}</p>
                <p className="truncate text-sm font-medium">
                  {stop.number ? `${stop.number.startsWith("#") ? stop.number : `#${stop.number}`} ` : ""}
                  {stop.customer}
                </p>
                <CustomerNote note={stop.note} fresh={stop.noteFromSite} label={text("customerNote")} />
                {stop.address ? <p className="truncate text-xs">{stop.address}</p> : null}
                <ul className="mt-1 text-sm">
                  {stop.items
                    .filter((item) => item.quantity > 0 && !/^(lieferung|delivery|tip|trinkgeld)$/i.test(item.name.trim()))
                    .map((item, index) => (
                      <li key={`${stop.id}-${index}`}>
                        {item.quantity}× {item.name}
                      </li>
                    ))}
                </ul>
                <PostalTicketButton day={day} orderId={stop.id} savedSrc={tickets[stop.id] ?? null} />
              </article>
            </li>
          ))}
          {routeStops.map((stop, index) => {
            const delivered = isDone(stop)
            const own = isSelf(stop)
            const cardBakery = own ? "" : singleBakery(stop.items) || stop.bakery
            const mixed = cardBakery ? [] : bakeriesIn(stop.items)
            const late = lateShare(stop.items)
            const cardFill = own || late === "half" ? "" : bakeryCardFill(mixed)
            const place = own
              ? ""
              : String(routeStops.slice(0, index).filter((item) => !isSelf(item)).length + 1)
            return (
              <li key={stop.id} data-driver-stop-row="">
                <DriverStopStack
                  map={
                    delivered || own || (isPickup(stop) && stop.bakery) ? null : (
                      <DriverStopMap
                        stopId={stop.id}
                        label={place}
                        title={stop.customer}
                        detail={stop.address}
                        latitude={stop.latitude}
                        longitude={stop.longitude}
                      />
                    )
                  }
                  card={
                <StableDetails
                  data-stop-id={stop.id}
                  data-items={goodsOnCard(stop.items)}
                  data-pickup={isPickup(stop) ? stop.bakery : undefined}
                  data-stop=""
                  data-goods={searchGoods(stop)}
                  style={
                    own
                      ? undefined
                      : {
                          ...lateCardStyle(late, cardBakery),
                          ...(cardFill ? { backgroundImage: cardFill } : {}),
                        }
                  }
                  className={cn(
                    "group rounded-lg px-3 py-1.5",
                    own
                      ? "bg-card ring-2 ring-foreground/30"
                      :                     cardFill
                        ? "text-neutral-950 group-open:bg-card group-open:[background-image:none]"
                        : cardBakery
                          ? cn(delivered ? BAKERY_COLOR[cardBakery] : DRIVER_OPEN_COLOR[cardBakery], "text-neutral-950")
                          : "bg-card",
                    late === "all" && "late-all",
                    late === "half" && "late-half",
                    "scroll-mt-12",
                    delivered
                      ? "stop-done opacity-100 border-0"
                      : "stop-open border border-black",
                    "data-[hit=true]:ring-2 data-[hit=true]:ring-amber-600 data-[dim=true]:opacity-40",
                  )}
                >
                  <summary className="flex cursor-pointer list-none items-center gap-3 group-open:items-start [&::-webkit-details-marker]:hidden">
                    <span className="w-6 shrink-0 text-sm tabular-nums text-muted-foreground">
                      {place}
                    </span>
                    <span dir="auto" className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold group-open:items-start">
                      <span className="min-w-0 truncate group-open:overflow-visible group-open:whitespace-normal group-open:break-words">
                        {stop.customer}
                        {own ? (
                          <span className="font-normal text-muted-foreground">
                            {" "}
                            {stop.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}
                          </span>
                        ) : null}
                      </span>
                      {stop.newCustomer ? (
                        <span
                          data-new-customer=""
                          className="shrink-0 rounded-md bg-amber-400 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide text-neutral-950"
                        >
                          {text("newCustomer")}
                        </span>
                      ) : null}
                    </span>
                    {mixed.length > 0 && !cardFill ? (
                      <span className="flex shrink-0 gap-1" aria-hidden>
                        {mixed.map((bakery) => (
                          <span
                            key={bakery}
                            className={cn("size-3 rounded-full ring-1 ring-black/10", BAKERY_COLOR[bakery])}
                          />
                        ))}
                      </span>
                    ) : null}
                    {delivered ? (
                      stop.deliveredAt ? (
                        <DeliveredTime at={stop.deliveredAt} locale={locale} />
                      ) : (
                        <span className="max-w-40 shrink-0 text-right text-xs text-muted-foreground">
                          {isPickup(stop) ? text("pickedUp") : text("delivered")}
                        </span>
                      )
                    ) : null}
                    <ChevronDown
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <div className="mt-2 border-t pt-2">
                    <div data-stop-note="">
                      <CustomerNote note={stop.note} fresh={stop.noteFromSite} label={text("customerNote")} />
                    </div>
                    <p data-stop-address="" dir="auto" className="text-xl font-bold leading-snug">
                      {stop.address === "Адрес не указан" ? text("addressMissing") : stop.address}
                    </p>
                    {stop.newCustomer ? (
                      <p data-new-customer-hint="" className="mt-2 rounded-md bg-amber-100 px-2 py-1.5 text-sm font-semibold text-neutral-950">
                        {text("newCustomerHint")}
                      </p>
                    ) : null}
                    {stop.deliveredAt ? (
                      <p className="mt-1 text-sm">
                        {isPickup(stop) ? text("pickedUp") : text("delivered")}{" "}
                        {formatDriverTime(stop.deliveredAt, locale)}
                      </p>
                    ) : null}
                    {stop.approachNote ? (
                      <p data-approach-note="" className="mt-1 text-sm">
                        {stop.approachNote}
                      </p>
                    ) : null}
                    {own ? (
                      <StopItems items={stop.items} tintRows text={text} />
                    ) : isPickup(stop) && stop.bakery ? (
                      <BakeryNoteCamera
                        day={day}
                        bakery={stop.bakery}
                        notes={notes.filter((note) => note.bakery === stop.bakery)}
                        invoice={
                          stop.items.length > 0 ? (
                            <StopItems items={stop.items} tintRows={false} invoice text={text} />
                          ) : (
                            <p className="mt-1 text-sm text-neutral-700">
                              {text("noBakeryGoods")}
                            </p>
                          )
                        }
                        map={<MapGo destination={nextMapDestination(routeStops, index)} />}
                        pickup={
                          delivered ? null : { stopId: stop.id, shopify: stop.canComplete }
                        }
                      />
                    ) : (
                      <DriverCustomerGoods
                        after={
                          delivered || own || (isPickup(stop) && stop.bakery) ? null : (
                            <CustomerStopActions
                              stopId={stop.id}
                              bakeries={pickupBakeries(stop.items)}
                              itemKeys={packItemKeys(stop.items, cardBakery)}
                              destination={mapDestination(stop)}
                              latitude={stop.latitude}
                              longitude={stop.longitude}
                              day={day}
                              shopify={stop.canComplete}
                              confirmLabel={text("confirm")}
                            />
                          )
                        }
                      >
                        <StopItems
                          items={stop.items}
                          stopId={stop.id}
                          tintRows={!cardBakery}
                          fallbackBakery={cardBakery}
                          text={text}
                        />
                      </DriverCustomerGoods>
                    )}
                    {own || (isPickup(stop) && stop.bakery) ? null : (
                      <DeliveryProofCamera
                        day={day}
                        stopId={stop.id}
                        savedSrc={proofs[stop.id]?.src ?? ""}
                      />
                    )}
                  </div>
                </StableDetails>
                  }
                />
              </li>
            )
          })}
        </ul>
        </DriverSearch>
        </CollectedGoods>
      )}
      <HomeLeg home={home} place={listed.length + 1} />
      </FinishBody>
    </div>
    </DriverFinishProvider>
    </DriverCorrectionScope>
  )
}

function pastDayReview(
  stops: DriverStop[],
  startedAt: string | null,
  untilAt: string | null,
  pay: DriverDayPay,
  basketCharge: number,
) {
  const customers = stops.filter((stop) => !isPickup(stop))
  const delivered = customers.filter(isDone).length
  const stamps = spanStamps(
    stops.flatMap((stop) => (stop.deliveredAt ? [stop.deliveredAt] : [])),
    { at: startedAt, until: untilAt },
  )
  const started = startedAt || (stamps.length > 0 ? stamps.reduce((left, right) => (left < right ? left : right)) : null)
  const complete = customers.length > 0 && delivered === customers.length
  const finished = complete && stamps.length > 0 ? stamps.reduce((left, right) => (left > right ? left : right)) : null
  const tips = tipTotal(stops)
  const earned = pay.settled ? pay.settled.earned : liveEarned(stamps, pay, tips, basketCharge)
  return { customers: customers.length, delivered, started, finished, earned, tips }
}

function liveEarned(stamps: string[], pay: DriverDayPay, tips: number, basketCharge: number) {
  const wage = wageFor(driveMinutes(stamps), pay.hourlyRate)
  const money = moneyBonusTotal(pay.bonuses)
  return Math.max(0, Math.round(((wage ?? 0) + tips + money - basketCharge) * 100) / 100)
}

function PastDayCard({
  review,
  locale,
  text,
}: {
  review: { delivered: number; started: string | null; finished: string | null; earned: number; tips: number }
  locale: string
  text: DriverText
}) {
  const rows = [
    { label: text("pastDelivered"), value: String(review.delivered) },
    { label: text("pastStarted"), value: review.started ? formatDriverClock(review.started, locale) : "—" },
    { label: text("pastFinished"), value: review.finished ? formatDriverClock(review.finished, locale) : "—" },
    { label: text("pastEarned"), value: formatEuro(review.earned) },
  ]
  return (
    <section className="rounded-2xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <dl className="flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{row.value}</dd>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t pt-2">
          <dt className="text-sm text-muted-foreground">{text("tipLine")}</dt>
          <dd className="text-lg font-semibold tabular-nums">{formatEuro(review.tips)}</dd>
        </div>
      </dl>
    </section>
  )
}

export function tipTotal(stops: DriverStop[]) {
  return stops.reduce((sum, stop) => {
    for (const item of stop.items) {
      if (item.name === "Trinkgeld" && typeof item.amount === "number") sum += item.amount
    }
    return sum
  }, 0)
}

export function formatEuro(amount: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(amount)
}

async function roadPath(points: RouteMapPoint[]) {
  if (points.length < 2) return []
  return storedDrivingPath(
    points.flatMap((point) =>
      point.kind === "depot"
        ? []
        : [
            {
              id: point.id,
              address: point.detail,
              latitude: point.latitude,
              longitude: point.longitude,
            } satisfies RouteStop,
          ],
    ),
  )
}

function routePoints(stops: DriverStop[], home: DriverHome, text: DriverText): RouteMapPoint[] {
  const places = stops.flatMap((stop, index) => {
    if (stop.latitude == null || stop.longitude == null) return []
    return [
      {
        id: stop.id,
        latitude: stop.latitude,
        longitude: stop.longitude,
        kind: stop.id.startsWith("pick:") ? "pickup" as const : "stop" as const,
        label: String(index + 1),
        title: stop.customer,
        detail: stop.address,
      },
    ]
  })
  if (places.length === 0) return []
  return [
    {
      id: "depot",
      latitude: 50.7475055,
      longitude: 6.15996,
      kind: "depot",
      label: "B",
      title: "Brötli",
      detail: BAKERY,
    },
    ...places,
    ...(home.latitude != null && home.longitude != null
      ? [
          {
            id: "home",
            latitude: home.latitude,
            longitude: home.longitude,
            kind: "home" as const,
            label: "H",
            title: home.name || text("home"),
            detail: home.address,
          },
        ]
      : []),
  ]
}

function nextMapDestination(stops: DriverStop[], index: number) {
  for (const stop of stops.slice(index + 1)) {
    if (isSelf(stop) || isDone(stop)) continue
    const destination = mapDestination(stop)
    if (destination) return destination
  }
  return ""
}

function mapDestination(stop: DriverStop) {
  if (stop.latitude != null && stop.longitude != null) {
    return `${stop.latitude},${stop.longitude}`
  }
  const address = stop.address.trim()
  if (!address || address === "Адрес не указан") return ""
  return address
}

function pendingByBakery(stops: DriverStop[]) {
  const pending = { Heidbüchel: [] as string[], Moss: [] as string[], Kockartz: [] as string[] }
  for (const stop of stops) {
    if (isPickup(stop) || isDone(stop)) continue
    for (const bakery of pickupBakeries(stop.items)) pending[bakery].push(stop.id)
  }
  return pending
}

function isDone(stop: DriverStop) {
  return Boolean(stop.deliveredAt) || (stop.canComplete && stop.status === "delivered")
}

function goodsOnCard(items: DriverStop["items"]) {
  return items.filter(
    (item) => item.quantity > 0 && item.name !== "Trinkgeld" && !/^(lieferung|delivery)$/i.test(item.name),
  ).length
}

function searchGoods(stop: DriverStop) {
  if (isPickup(stop)) return undefined
  const keys = stop.items.flatMap((item) =>
    item.name === "Trinkgeld" ? [] : [productSearchKey(`${item.name} ${item.article}`)],
  )
  return keys.join("|")
}

function isPickup(stop: DriverStop) {
  return stop.id.startsWith("pick:")
}

function isSelf(stop: DriverStop) {
  return stop.id.startsWith("self:")
}

function CustomerNote({ note, fresh, label }: { note: string; fresh?: boolean; label: string }) {
  const text = note.trim()
  if (!text) return null
  const color = fresh ? "#ca8a04" : "#7a1f33"
  return (
    <p
      dir="auto"
      className="mb-2 text-xl font-bold leading-snug whitespace-pre-wrap"
      style={{ color }}
    >
      <span className="mb-0.5 block text-xs font-semibold uppercase tracking-wide" style={{ color }}>{label}</span>
      {text}
    </p>
  )
}

const DRIVER_OPEN_COLOR: Record<DriverBakery, string> = {
  Heidbüchel: "bg-[#ffe08a]",
  Moss: "bg-[#b7e4a4]",
  Kockartz: "bg-[#ddb07a]",
}

const BAKERY_HEX: Record<DriverBakery, string> = {
  Heidbüchel: "#fff3c4",
  Moss: "#dff3d8",
  Kockartz: "#e8c9a4",
}

function lateShare(items: DriverItem[]) {
  const goods = items.filter((item) => item.name !== "Trinkgeld")
  const late = goods.filter((item) => item.addition).length
  if (late === 0 || goods.length === 0) return "none"
  if (late === goods.length) return "all"
  return "half"
}

function lateCardStyle(late: ReturnType<typeof lateShare>, bakery: DriverBakery | ""): CSSProperties | undefined {
  if (late !== "half") return undefined
  return { "--card-rest": bakery ? BAKERY_HEX[bakery] : "var(--card)" } as CSSProperties
}

function singleBakery(items: DriverItem[]) {
  const goods = items.filter((item) => item.name !== "Trinkgeld")
  const first = goods[0]?.bakery
  if (!first || goods.some((item) => item.bakery !== first)) return ""
  return first
}

function bakeriesIn(items: DriverItem[]) {
  return [...new Set(items.flatMap((item) => (item.bakery ? [item.bakery] : [])))]
}

function pickupBakeries(items: DriverItem[]) {
  const bakeries = bakeriesIn(items)
  if (items.some((item) => isEggName(item.name)) && !bakeries.includes("Heidbüchel")) {
    bakeries.push("Heidbüchel")
  }
  return bakeries
}

function packItemKeys(items: DriverItem[], fallbackBakery: DriverItem["bakery"]) {
  return requiredPickupKeys(items, fallbackBakery)
}

function StopItems({
  items,
  tintRows,
  invoice = false,
  stopId,
  fallbackBakery = "",
  text,
}: {
  items: DriverItem[]
  tintRows: boolean
  invoice?: boolean
  stopId?: string
  fallbackBakery?: DriverItem["bakery"]
  text: DriverText
}) {
  if (items.length === 0) return null
  let shownAddition = false

  return (
    <ul className="mt-3 flex flex-col gap-3">
      {items.map((item, index) => {
        const additionHeading = item.addition === true && !shownAddition
        if (item.addition) shownAddition = true
        const className = cn(
          "group/line flex items-center gap-2",
          "group-data-[hit=true]:data-[match=false]:opacity-40",
          "group-data-[hit=true]:data-[match=true]:text-neutral-950",
          tintRows && item.bakery && cn("rounded-md px-2 py-1 text-neutral-950", BAKERY_COLOR[item.bakery]),
          item.addition && "rounded-md bg-amber-300 px-2 py-1 text-neutral-950",
        )
        const good =
          item.name === "Trinkgeld" ? undefined : productSearchKey(`${item.name} ${item.article}`)
        const correctable = Boolean(stopId) && item.name !== "Trinkgeld"
        const row = (
          <>
            {item.name === "Trinkgeld" ? null : (
              <DriverPhoto name={item.name} src={item.image} compact={invoice} />
            )}
            {correctable ? null : (
              <>
                <span
                  lang="de"
                  dir="auto"
                  className={cn(
                    "min-w-0 flex-1 break-words leading-snug",
                    invoice ? "text-lg font-medium" : "text-xl font-semibold",
                    "group-data-[hit=true]:group-data-[match=true]/line:text-neutral-950",
                  )}
                >
                  {item.name}
                </span>
                <span
                  className={cn(
                    "shrink-0 pl-1 font-semibold tabular-nums",
                    invoice ? "text-lg" : "text-xl",
                    "group-data-[hit=true]:group-data-[match=true]/line:text-neutral-950",
                  )}
                >
                  {item.amount == null ? `× ${item.quantity}` : formatEuro(item.amount)}
                </span>
              </>
            )}
          </>
        )
        const line = !stopId ? (
          <li key={`${item.name}-${index}`} data-good={good} className={className}>
            {row}
          </li>
        ) : (
          <PackedLine
            key={`${item.name}-${index}`}
            stopId={stopId}
            bakery={item.name === "Trinkgeld" || isEggName(item.name) ? "" : item.bakery || fallbackBakery}
            itemKey={
              isEggName(item.name)
                ? eggPickupKey(item, index)
                : driverItemKey(
                    { ...item, bakery: item.name === "Trinkgeld" ? "" : item.bakery || fallbackBakery },
                    index,
                  )
            }
            product={
              correctable ? { name: item.name, quantity: item.quantity, invoice } : undefined
            }
            data-good={good}
            className={className}
          >
            {row}
          </PackedLine>
        )
        if (!additionHeading) return line
        return (
          <Fragment key={`${item.name}-${index}`}>
            <li className="rounded-md bg-amber-400 px-3 py-2 text-xl font-black tracking-wide text-neutral-950 ring-2 ring-amber-800">
              {text("addition")}
            </li>
            {line}
          </Fragment>
        )
      })}
    </ul>
  )
}

function PrintenButton({ missing, day, text }: { missing: number; day: string; text: DriverText }) {
  const lit = missing > 0
  return (
    <Link
      href={`/driver/printen?day=${day}`}
      className="relative flex h-12 items-center justify-center rounded-xl bg-card text-base font-semibold ring-1 ring-foreground/10"
      aria-label={lit ? text("printenPickup", { count: missing }) : "Printen"}
    >
      Printen
      {lit ? (
        <span className="absolute top-1/2 right-3 grid h-6 min-w-6 -translate-y-1/2 place-items-center rounded-full bg-green-600 px-1.5 text-xs font-semibold text-white tabular-nums">
          {missing}
        </span>
      ) : null}
    </Link>
  )
}

async function bakeryNames() {
  try {
    return replacementNames(await listProducts())
  } catch {
    return replacementNames([])
  }
}
