import type { Metadata } from "next"
import { Suspense } from "react"

import { DeliveryPlanner } from "@/components/delivery-planner"
import { LiveOrderSync } from "@/components/live-order-sync"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { readClosureStore, subscriberClosedOn } from "@/lib/bakery-closures"
import { kockartzHotelIds, listB2bPortals } from "@/lib/b2b-portals"
import { dayIsPaused } from "@/lib/subscription-pause"
import { currentEveningLines, eveningOrderKey, listEveningOrderRecords } from "@/lib/evening-orders"
import { listOrdersByIds, listPlannableOrders, type PlannableOrder } from "@/lib/orders"
import { pickupStops } from "@/lib/partner-stops"
import { BISMARCK_SUBSCRIBER_ID, splitBismarckLines } from "@/lib/bismarck-saturday"
import { LANDHAUS_SUBSCRIBER_ID, splitPrintedOrder } from "@/lib/order-changes"
import { describeProduct } from "@/lib/product-article"
import { listLocatedPartners } from "@/lib/partners"
import { readCancelledOrders } from "@/lib/cancelled-orders"
import { readPostalIds } from "@/lib/postal-shipments"
import { readSkippedTourOrders } from "@/lib/skipped-tour-orders"
import { readMapboxUsage } from "@/lib/mapbox-usage"
import { readRoutePlans } from "@/lib/route-plan-store"
import { refundedShopifyIds } from "@/lib/shopify"
import { subscriptionStopId, subscriptionStops } from "@/lib/route-stops"
import { listLocatedSubscribers } from "@/lib/subscribers"
import type { Subscriber } from "@/lib/subscriber-types"

export const metadata: Metadata = {
  title: "Планирование доставок",
}

export default function RoutesPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string | string[] }>
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Планирование доставок
        </h1>
      </div>
      <LiveOrderSync />
      <Suspense fallback={<PlannerFallback />}>
        <PlannerSection searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function PlannerSection({
  searchParams,
}: {
  searchParams: Promise<{ day?: string | string[] }>
}) {
  const { day } = await searchParams
  const initialDay = Array.isArray(day) ? day[0] ?? "" : day ?? ""
  const [orders, subscribers, partners, eveningRecords, portals, savedPlans, postalIds, skipped, cancelled, mapboxUsage] = await Promise.all([
    listPlannableOrders(),
    listLocatedSubscribers(),
    listLocatedPartners(),
    listEveningOrderRecords(),
    listB2bPortals(),
    readRoutePlans(),
    readPostalIds(),
    readSkippedTourOrders(),
    readCancelledOrders(),
    readMapboxUsage(),
  ])
  const skippedIds = new Set(skipped.ids)
  const cancelledIds = new Set(cancelled.ids)
  const refundedShopify = await refundedIdsOf(orders)
  const plannedOrderIds = [
    ...new Set(
      Object.values(savedPlans).flatMap((plan) =>
        plan.stopIds.filter((id) => !id.startsWith("sub:") && !id.startsWith("pick:")),
      ),
    ),
  ]
  const openIds = new Set(orders.map((order) => order.id))
  const deliveredOnRoute = (
    await listOrdersByIds(plannedOrderIds.filter((id) => !openIds.has(id) && !skippedIds.has(id) && !cancelledIds.has(id)))
  ).filter((order) => !refundedShopify.has(order.shopifyOrderId))
  const eveningOrders = new Map(
    [...eveningRecords].map(([key, record]) => [key, currentEveningLines(record)]),
  )
  const token = process.env.MAPBOX_ACCESS_TOKEN?.trim() ?? ""
  const mapboxToken = token.startsWith("sk.") ? "" : token
  const subscriptions = await portalTourStops(
    subscribers,
    eveningOrders,
    eveningRecords,
    kockartzHotelIds(portals),
  )
  const tourOrders = orders.filter(
    (order) => !skippedIds.has(order.id) && !cancelledIds.has(order.id) && !refundedShopify.has(order.shopifyOrderId),
  )
  const refundedIds = orders.flatMap((order) => (refundedShopify.has(order.shopifyOrderId) ? [order.id] : []))
  const days = [
    ...tourOrders.map((order) => order.deliveryDate ?? ""),
    ...subscriptions.map((stop) => stop.deliveryDate ?? ""),
  ]
  return (
    <>
    {mapboxUsage.warning ? (
      <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">{mapboxUsage.warning}</p>
    ) : null}
    <DeliveryPlanner
      orders={[
        ...tourOrders,
        ...deliveredOnRoute,
        ...subscriptions,
        ...pickupStops(partners, days),
      ]}
      mapboxToken={mapboxToken}
      savedPlans={savedPlans}
      postalIds={postalIds}
      refundedIds={refundedIds}
      initialDay={initialDay}
    />
    </>
  )
}

async function refundedIdsOf(orders: PlannableOrder[]) {
  try {
    return await refundedShopifyIds(orders.flatMap((order) => (order.shopifyOrderId ? [order.shopifyOrderId] : [])))
  } catch (error) {
    console.error("[shopify refund]", error instanceof Error ? error.message : error)
    return new Set<string>()
  }
}

async function portalTourStops(
  subscribers: Subscriber[],
  eveningOrders: Map<string, ReturnType<typeof currentEveningLines>>,
  eveningRecords: Awaited<ReturnType<typeof listEveningOrderRecords>>,
  hotelIds: Set<string>,
) {
  const byId = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber]))
  const closures = await readClosureStore()
  const summaryFor = (subscriberId: string, day: string, lines: ReturnType<typeof currentEveningLines>) => {
    if (subscriberId === BISMARCK_SUBSCRIBER_ID) {
      const versions = eveningRecords.get(eveningOrderKey(subscriberId, day))?.versions ?? []
      const earlierDays: Array<{ day: string; lines: typeof lines }> = []
      for (const [key, record] of eveningRecords) {
        const split = key.lastIndexOf("|")
        if (split <= 0 || key.slice(0, split) !== subscriberId) continue
        const orderDay = key.slice(split + 1)
        if (orderDay >= day) continue
        const previous = currentEveningLines(record)
        if (previous.length === 0) continue
        earlierDays.push({ day: orderDay, lines: previous })
      }
      const { main, additions } = splitBismarckLines(day, lines, versions, earlierDays)
      if (additions.length === 0) return lines.map((line) => describeProduct(line).line).join(", ")
      const mainText = main.map((line) => `${line.name} × ${line.quantity}`).join(", ") || "обычного заказа нет"
      const extraText = additions.map((line) => `${line.name} × ${line.quantity}`).join(", ")
      return `Основной заказ: ${mainText}. Nachbestellung: ${extraText}`
    }
    if (subscriberId !== LANDHAUS_SUBSCRIBER_ID) {
      return lines.map((line) => describeProduct(line).line).join(", ")
    }
    const versions = eveningRecords.get(eveningOrderKey(subscriberId, day))?.versions ?? []
    const { main, additions } = splitPrintedOrder(day, versions)
    if (additions.length === 0) return lines.map((line) => describeProduct(line).line).join(", ")
    const mainText = main.map((line) => `${line.name} × ${line.quantity}`).join(", ") || "до 17:00 заказа не было"
    const extraText = additions.map((line) => `${line.name} × ${line.quantity}`).join(", ")
    return `Основной заказ: ${mainText}. Дозаказ: ${extraText}`
  }
  const stops = (await subscriptionStops(subscribers)).flatMap((stop) => {
    const match = /^sub:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(stop.id)
    if (!match?.[1] || !match[2]) return [stop]
    const lines = eveningOrders.get(eveningOrderKey(match[1], match[2])) ?? []
    if (hotelIds.has(match[1])) {
      if (lines.length === 0) return []
      return [{ ...stop, summary: summaryFor(match[1], match[2], lines) }]
    }
    if (lines.length === 0) return [stop]
    return [{ ...stop, summary: summaryFor(match[1], match[2], lines) }]
  })
  const scheduled = new Set(stops.map((stop) => stop.id))
  const extras: PlannableOrder[] = []
  for (const [key, lines] of eveningOrders) {
    const split = key.lastIndexOf("|")
    const subscriberId = key.slice(0, split)
    const day = key.slice(split + 1)
    if (lines.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    const id = subscriptionStopId(subscriberId, day)
    if (scheduled.has(id)) continue
    const subscriber = byId.get(subscriberId)
    if (!subscriber || subscriber.archivedAt) continue
    if (subscriberClosedOn(subscriber, day, closures) || dayIsPaused(subscriber.pauses, day)) continue
    extras.push({
      id,
      shopifyOrderId: "",
      number: "Або",
      customer: subscriber.name,
      phone: subscriber.phone,
      address: subscriber.address || "Адрес не указан",
      status: "pending",
      deliveryDate: day,
      latitude: subscriber.latitude,
      longitude: subscriber.longitude,
      source: "subscription",
      sequence: 0,
      summary: summaryFor(subscriberId, day, lines),
      addedAfterPlan: true,
    })
  }
  return [...stops, ...extras]
}

function PlannerFallback() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Доставки</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </CardContent>
    </Card>
  )
}
