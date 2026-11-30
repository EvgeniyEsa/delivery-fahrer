import type { Metadata } from "next"
import { Suspense } from "react"

import { DeliveryPlanner } from "@/components/delivery-planner"
import { LiveOrderSync } from "@/components/live-order-sync"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { kockartzHotelIds, listB2bPortals } from "@/lib/b2b-portals"
import { currentEveningLines, eveningOrderKey, listEveningOrderRecords } from "@/lib/evening-orders"
import { listPlannableOrders, type PlannableOrder } from "@/lib/orders"
import { pickupStops } from "@/lib/partner-stops"
import { LANDHAUS_SUBSCRIBER_ID, splitPrintedOrder } from "@/lib/order-changes"
import { describeProduct } from "@/lib/product-article"
import { listLocatedPartners } from "@/lib/partners"
import { subscriptionStopId, subscriptionStops } from "@/lib/route-stops"
import { listLocatedSubscribers } from "@/lib/subscribers"
import type { Subscriber } from "@/lib/subscriber-types"

export const metadata: Metadata = {
  title: "Планирование доставок",
}

export default function RoutesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Планирование доставок
        </h1>
        <p className="text-sm text-muted-foreground">
          Сначала заезд в Heidbüchel, потом в Moss, потом в Kockartz. Между пекарнями можно завезти только то, что уже забрано. Остальное — после последнего заезда.
        </p>
      </div>
      <LiveOrderSync />
      <Suspense fallback={<PlannerFallback />}>
        <PlannerSection />
      </Suspense>
    </div>
  )
}

async function PlannerSection() {
  const [orders, subscribers, partners, eveningRecords, portals] = await Promise.all([
    listPlannableOrders(),
    listLocatedSubscribers(),
    listLocatedPartners(),
    listEveningOrderRecords(),
    listB2bPortals(),
  ])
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
  const days = [
    ...orders.map((order) => order.deliveryDate ?? ""),
    ...subscriptions.map((stop) => stop.deliveryDate ?? ""),
  ]
  return (
    <DeliveryPlanner
      orders={[
        ...orders,
        ...subscriptions,
        ...pickupStops(partners, days),
      ]}
      mapboxToken={mapboxToken}
    />
  )
}

async function portalTourStops(
  subscribers: Subscriber[],
  eveningOrders: Map<string, ReturnType<typeof currentEveningLines>>,
  eveningRecords: Awaited<ReturnType<typeof listEveningOrderRecords>>,
  hotelIds: Set<string>,
) {
  const byId = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber]))
  const summaryFor = (subscriberId: string, day: string, lines: ReturnType<typeof currentEveningLines>) => {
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
    if (!match?.[1] || !match[2] || !hotelIds.has(match[1])) return [stop]
    const lines = eveningOrders.get(eveningOrderKey(match[1], match[2])) ?? []
    if (lines.length === 0) return []
    return [{ ...stop, summary: summaryFor(match[1], match[2], lines) }]
  })
  const scheduled = new Set(stops.map((stop) => stop.id))
  const extras: PlannableOrder[] = []
  for (const [key, lines] of eveningOrders) {
    const split = key.lastIndexOf("|")
    const subscriberId = key.slice(0, split)
    const day = key.slice(split + 1)
    if (!hotelIds.has(subscriberId) || lines.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    const id = subscriptionStopId(subscriberId, day)
    if (scheduled.has(id)) continue
    const subscriber = byId.get(subscriberId)
    if (!subscriber || subscriber.archivedAt) continue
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
