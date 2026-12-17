"use server"

import { refresh, revalidatePath } from "next/cache"

import { kockartzHotelIds, listB2bPortals } from "@/lib/b2b-portals"
import { eveningOrderKey, listEveningOrders, moveEveningOrder, replaceRemoteEveningLines, type EveningLine } from "@/lib/evening-orders"
import { readDriverHome } from "@/lib/driver-home"
import { listOrdersByIds, type PlannableOrder } from "@/lib/orders"
import { writeSkippedTourOrder } from "@/lib/skipped-tour-orders"
import { listPickupStopsByIds } from "@/lib/partner-stops"
import { omitFromBakerOrder } from "@/lib/delivery-bakeries"
import { isEggName } from "@/lib/product-article"
import { bakeryFromName, bakeryHint, driverBakeryLookup, type DriverBakery } from "@/lib/product-photos"
import { listProducts } from "@/lib/products"
import { parseRoute, parseRoutePlans } from "@/lib/route-plan"
import { writeRoutePlan } from "@/lib/route-plan-store"
import { listSubscriptionStopsByIds } from "@/lib/route-stops"
import {
  arrangeAroundAnchorsByRoad,
  buildDeliveryPlan,
  depot,
  measureRoadRoute,
  type AnchoredStop,
} from "@/lib/routing"
import { getShopifyOrderItems, type ShopifyOrderItem } from "@/lib/shopify"
import { addSubscriberDeliveryDay, listSubscribers, rescheduleSubscriberDay } from "@/lib/subscribers"
import { requireOfficeSession } from "@/lib/office-session"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { listDriverStops } from "@/lib/driver-stops"

export type DeliveryStop = {
  id: string
  number: string
  customer: string
  phone: string
  address: string
  latitude: number
  longitude: number
}

export type DeliveryPlanResult =
  | {
      ok: true
      depotName: string
      depotAddress: string
      deliveryDate: string | null
      stops: DeliveryStop[]
      skippedWithoutCoordinates: number
      distanceMeters: number
      durationSeconds: number
      geometry: Array<[number, number]>
      roadRoute: boolean
    }
  | { ok: false; error: string }

const MAX_STOPS = 101
const SUBSCRIPTION_STOP = /^sub:([^:]+):(\d{4}-\d{2}-\d{2})$/

export async function rescheduleTourStop(stopId: string, nextDay: string | null) {
  await requireOfficeSession()
  const match = SUBSCRIPTION_STOP.exec(stopId)
  if (!match?.[1] || !match[2]) {
    return { ok: false as const, error: "Эту остановку нельзя перенести. Пекарни остаются в туре." }
  }
  const subscriberId = match[1]
  const from = match[2]
  if (nextDay !== null && !/^\d{4}-\d{2}-\d{2}$/.test(nextDay)) {
    return { ok: false as const, error: "Выберите дату" }
  }
  if (nextDay === from) return { ok: true as const }

  const saved = await rescheduleSubscriberDay(subscriberId, from, nextDay)
  if (!saved.ok) return saved
  const moved = await moveEveningOrder(subscriberId, from, nextDay)
  if (!moved.ok) return moved
  await relocatePlannedStop(from, stopId, nextDay)

  revalidatePath("/routes")
  revalidatePath("/driver")
  revalidatePath("/subscriptions")
  revalidatePath("/invoices")
  refresh()
  return { ok: true as const }
}

export async function duplicateTourStop(
  stopId: string,
  nextDay: string,
  lines: Array<{ name: string; article: string; quantity: number }>,
) {
  await requireOfficeSession()
  const match = SUBSCRIPTION_STOP.exec(stopId)
  if (!match?.[1] || !match[2]) {
    return { ok: false as const, error: "Эту остановку нельзя дублировать. Пекарни и заказы с сайта остаются как есть." }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDay)) return { ok: false as const, error: "Выберите дату" }
  if (nextDay === match[2]) return { ok: false as const, error: "Выберите другую дату" }

  const catalog = await listProducts()
  const cleaned: EveningLine[] = []
  for (const line of lines) {
    const name = line.name.trim()
    const quantity = line.quantity
    if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) continue
    const article = line.article.trim() || articleFromCatalog(catalog, name) || "—"
    cleaned.push({ name, article, quantity })
  }
  if (cleaned.length === 0) return { ok: false as const, error: "В заказе нет позиций." }

  const added = await addSubscriberDeliveryDay(match[1], nextDay)
  if (!added.ok) return added
  const saved = await replaceRemoteEveningLines(match[1], nextDay, cleaned)
  if (!saved.ok) return { ok: false as const, error: "Не удалось сохранить копию заказа." }
  await includePlannedStop(nextDay, stopId.replace(/:\d{4}-\d{2}-\d{2}$/, `:${nextDay}`))

  revalidatePath("/routes")
  revalidatePath("/driver")
  revalidatePath("/subscriptions")
  revalidatePath("/invoices")
  refresh()
  return { ok: true as const }
}

export async function catalogProductNames() {
  await requireOfficeSession()
  const products = await listProducts()
  return [...new Set(products.map((product) => product.name.trim()).filter(Boolean))].sort((left, right) =>
    left.localeCompare(right, "de"),
  )
}

export async function saveRouteStopLines(stopId: string, lines: Array<{ name: string; article: string; quantity: number }>) {
  await requireOfficeSession()
  const match = SUBSCRIPTION_STOP.exec(stopId)
  if (!match?.[1] || !match?.[2]) {
    return { ok: false as const, error: "Эту остановку нельзя править. Пекарни и заказы с сайта остаются как есть." }
  }
  const catalog = await listProducts()
  const cleaned: EveningLine[] = []
  for (const line of lines) {
    const name = line.name.trim()
    const quantity = line.quantity
    if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) continue
    const article = line.article.trim() || articleFromCatalog(catalog, name) || "—"
    cleaned.push({ name, article, quantity })
  }
  const saved = await replaceRemoteEveningLines(match[1], match[2], cleaned)
  if (!saved.ok && saved.error === "empty") {
    return { ok: false as const, error: "Нельзя убрать все позиции. Иначе вернётся постоянный заказ." }
  }
  if (!saved.ok) return { ok: false as const, error: "Не удалось сохранить позиции." }
  revalidatePath("/routes")
  revalidatePath("/driver")
  revalidatePath("/subscriptions")
  revalidatePath("/invoices")
  refresh()
  return { ok: true as const }
}

function articleFromCatalog(catalog: Awaited<ReturnType<typeof listProducts>>, name: string) {
  const needle = name.toLocaleLowerCase("de-DE")
  const hit = catalog.find((product) => product.name.trim().toLocaleLowerCase("de-DE") === needle && product.sku.trim())
  return hit?.sku.trim() ?? ""
}

async function includePlannedStop(day: string, stopId: string) {
  const text = await readStoredText("route-plans.json")
  if (!text) return
  let plans: ReturnType<typeof parseRoutePlans>
  try {
    plans = parseRoutePlans(JSON.parse(text))
  } catch {
    return
  }
  const target = plans[day]
  if (!target || target.stopIds.includes(stopId)) return
  target.stopIds.splice(await plannedInsertionIndex(target.stopIds, stopId), 0, stopId)
  await writeDataText("route-plans.json", `${JSON.stringify(plans, null, 2)}\n`)
}

async function plannedInsertionIndex(stopIds: string[], stopId: string) {
  const text = await readStoredText("subscribers.json")
  if (!text) return stopIds.length
  let rows: unknown
  try {
    rows = JSON.parse(text)
  } catch {
    return stopIds.length
  }
  if (!Array.isArray(rows)) return stopIds.length
  const located = new Map<string, { latitude: number; longitude: number }>()
  for (const row of rows) {
    if (!row || typeof row !== "object") continue
    const record = row as { id?: unknown; latitude?: unknown; longitude?: unknown }
    if (typeof record.id !== "string") continue
    if (typeof record.latitude !== "number" || typeof record.longitude !== "number") continue
    located.set(record.id, { latitude: record.latitude, longitude: record.longitude })
  }
  const extra = located.get(/^sub:([^:]+):/.exec(stopId)?.[1] ?? "")
  if (!extra) return stopIds.length
  let best = -1
  let bestDistance = Number.POSITIVE_INFINITY
  stopIds.forEach((id, index) => {
    const stop = located.get(/^sub:([^:]+):/.exec(id)?.[1] ?? "")
    if (!stop) return
    const distance = (stop.latitude - extra.latitude) ** 2 + (stop.longitude - extra.longitude) ** 2
    if (distance < bestDistance) {
      best = index
      bestDistance = distance
    }
  })
  return best < 0 ? stopIds.length : best + 1
}

async function relocatePlannedStop(fromDay: string, fromId: string, toDay: string | null) {
  const text = await readStoredText("route-plans.json")
  if (!text) return
  let plans: ReturnType<typeof parseRoutePlans>
  try {
    plans = parseRoutePlans(JSON.parse(text))
  } catch {
    return
  }
  const source = plans[fromDay]
  if (source) source.stopIds = source.stopIds.filter((id) => id !== fromId)
  if (toDay) {
    const nextId = fromId.replace(/:\d{4}-\d{2}-\d{2}$/, `:${toDay}`)
    const target = plans[toDay]
    if (target && !target.stopIds.includes(nextId)) target.stopIds.push(nextId)
  }
  await writeDataText("route-plans.json", `${JSON.stringify(plans, null, 2)}\n`)
}

export async function removeWebsiteOrderFromTour(orderId: string) {
  await requireOfficeSession()
  const id = orderId.trim()
  if (!id || id.startsWith("sub:") || id.startsWith("pick:")) {
    return { ok: false as const, error: "Эту остановку нельзя убрать так." }
  }
  const found = await listOrdersByIds([id])
  const order = found[0]
  if (!order || order.source !== "shopify") {
    return { ok: false as const, error: "Заказ с сайта не найден." }
  }
  const written = await writeSkippedTourOrder(order.id, order.shopifyOrderId)
  if (!written) return { ok: false as const, error: "Не удалось убрать заказ из тура." }
  revalidatePath("/routes")
  revalidatePath("/driver")
  refresh()
  return { ok: true as const }
}

export async function planDeliveries(
  orderIds: string[],
  fixedPrefix: string[] = [],
): Promise<DeliveryPlanResult> {
  await requireOfficeSession()
  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    return { ok: false, error: "Выберите хотя бы одну доставку" }
  }

  const uniqueIds = [...new Set(orderIds.map(String))]

  if (uniqueIds.length > MAX_STOPS) {
    return {
      ok: false,
      error: `За один маршрут можно выбрать не больше ${MAX_STOPS} заказов`,
    }
  }

  const orderIdsOnly = uniqueIds.filter(
    (id) => !id.startsWith("sub:") && !id.startsWith("pick:"),
  )
  const subscriptionIds = uniqueIds.filter((id) => id.startsWith("sub:"))
  const pickupIds = uniqueIds.filter((id) => id.startsWith("pick:"))
  let orders: PlannableOrder[]

  try {
    const [storedOrders, subscriptionOrders, pickupOrders] = await Promise.all([
      listOrdersByIds(orderIdsOnly),
      listSubscriptionStopsByIds(subscriptionIds),
      listPickupStopsByIds(pickupIds),
    ])
    orders = [...storedOrders, ...subscriptionOrders, ...pickupOrders]
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Не удалось прочитать доставки",
    }
  }

  if (orders.length === 0) {
    return { ok: false, error: "Выбранные доставки не найдены" }
  }

  const deliveryDates = new Set(orders.map((order) => order.deliveryDate ?? ""))
  if (deliveryDates.size > 1) {
    return {
      ok: false,
      error: "Маршрут можно собрать только из доставок на один день",
    }
  }

  const afterAnchor = await anchorsBeforeDelivery(orders)
  const ready = orders.flatMap((order) => {
    if (order.latitude === null || order.longitude === null) return []

    const stop: AnchoredStop & DeliveryStop = {
      id: order.id,
      number: order.number,
      customer: order.customer,
      phone: order.phone,
      address: order.address,
      latitude: order.latitude,
      longitude: order.longitude,
      afterAnchorIds: afterAnchor.get(order.id) ?? [],
    }

    return [stop]
  })

  if (ready.length === 0) {
    return { ok: false, error: "У выбранных заказов нет координат" }
  }

  const pickupOrder = orders
    .filter((order) => order.source === "pickup")
    .sort((left, right) => left.sequence - right.sequence)
    .map((order) => order.id)
  const home = await readDriverHome()
  const homeStop =
    home.latitude != null && home.longitude != null
      ? {
          id: "home",
          address: home.address,
          latitude: home.latitude,
          longitude: home.longitude,
        }
      : null
  const byReadyId = new Map(ready.map((stop) => [stop.id, stop]))
  const prefix = fixedPrefix.flatMap((id) => {
    const stop = byReadyId.get(id)
    return stop ? [stop] : []
  })
  const plan = prefix.length
    ? await measureRoadRoute(
        await arrangeAroundAnchorsByRoad(
          prefix,
          ready.flatMap((stop) => {
            if (prefix.some((fixed) => fixed.id === stop.id)) return []
            const lastId = prefix[prefix.length - 1]?.id
            return [
              {
                ...stop,
                afterAnchorIds: [
                  ...new Set([...(stop.afterAnchorIds ?? []), ...(lastId ? [lastId] : [])]),
                ],
              },
            ]
          }),
          homeStop,
        ),
      )
    : await buildDeliveryPlan(ready, pickupOrder, homeStop)
  const stopsById = new Map(ready.map((stop) => [stop.id, stop]))

  return {
    ok: true,
    depotName: depot.name,
    depotAddress: depot.address,
    deliveryDate: orders[0]?.deliveryDate ?? null,
    stops: plan.stops.flatMap((stop) => {
      const order = stopsById.get(stop.id)
      return order ? [order] : []
    }),
    skippedWithoutCoordinates: orders.length - ready.length,
    distanceMeters: plan.distanceMeters,
    durationSeconds: plan.durationSeconds,
    geometry: plan.geometry?.coordinates ?? [],
    roadRoute: plan.roadRoute,
  }
}

export async function saveDeliveryRoute(plan: {
  deliveryDate: string | null
  stops: Array<{ id: string }>
  distanceMeters: number
  durationSeconds: number
  geometry: Array<[number, number]>
  roadRoute: boolean
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireOfficeSession()
  const day = plan.deliveryDate ?? ""
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { ok: false, error: "У маршрута нет дня доставки" }
  }
  const saved = parseRoute({
    stopIds: plan.stops.map((stop) => stop.id),
    distanceMeters: plan.distanceMeters,
    durationSeconds: plan.durationSeconds,
    geometry: plan.geometry,
    roadRoute: plan.roadRoute,
  })
  if (!saved) return { ok: false, error: "Маршрут не удалось записать" }
  const written = await writeRoutePlan(day, saved)
  if (!written) return { ok: false, error: "Маршрут не сохранился" }
  revalidatePath("/routes")
  revalidatePath("/driver")
  return { ok: true }
}

export async function remeasureDeliveries(
  stops: DeliveryStop[],
): Promise<
  | {
      ok: true
      distanceMeters: number
      durationSeconds: number
      geometry: Array<[number, number]>
      roadRoute: boolean
    }
  | { ok: false; error: string }
> {
  await requireOfficeSession()
  if (!Array.isArray(stops) || stops.length === 0) {
    return { ok: false, error: "В маршруте нет остановок" }
  }

  if (stops.length > MAX_STOPS) {
    return {
      ok: false,
      error: `За один маршрут можно выбрать не больше ${MAX_STOPS} заказов`,
    }
  }

  const routeStops = stops.flatMap((stop) => {
    if (
      typeof stop.latitude !== "number" ||
      typeof stop.longitude !== "number" ||
      !Number.isFinite(stop.latitude) ||
      !Number.isFinite(stop.longitude)
    ) {
      return []
    }

    return [
      {
        id: String(stop.id),
        address: String(stop.address ?? ""),
        latitude: stop.latitude,
        longitude: stop.longitude,
      },
    ]
  })

  if (routeStops.length !== stops.length) {
    return { ok: false, error: "У остановки нет координат" }
  }

  const plan = await measureRoadRoute(routeStops)

  return {
    ok: true,
    distanceMeters: plan.distanceMeters,
    durationSeconds: plan.durationSeconds,
    geometry: plan.geometry?.coordinates ?? [],
    roadRoute: plan.roadRoute,
  }
}

async function anchorsBeforeDelivery(orders: PlannableOrder[]) {
  const anchorByBakery = new Map<DriverBakery, string>()
  for (const order of orders) {
    if (order.source !== "pickup") continue
    const bakery = bakeryFromName(order.customer)
    if (bakery) anchorByBakery.set(bakery, order.id)
  }

  const deliveries = orders.filter((order) => order.source !== "pickup")
  const [catalog, subscribers, eveningOrders, portals] = await Promise.all([
    listProducts(),
    listSubscribers(),
    listEveningOrders(),
    listB2bPortals(),
  ])
  const hotelIds = kockartzHotelIds(portals)
  const bakeryOf = driverBakeryLookup(catalog)
  const subscriberById = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber]))
  let shopifyItems = new Map<string, ShopifyOrderItem[]>()
  try {
    shopifyItems = await getShopifyOrderItems(
      deliveries.flatMap((order) => (order.shopifyOrderId ? [order.shopifyOrderId] : [])),
    )
  } catch (error) {
    console.error("[route bakeries]", error instanceof Error ? error.message : error)
  }

  const result = new Map<string, string[]>()
  for (const order of deliveries) {
    const lines = linesFor(order, subscriberById, eveningOrders, shopifyItems, hotelIds)
    const needed = new Set<DriverBakery>()
    const goods = lines.filter((line) => !isEggName(line.name))
    let unknown = goods.length === 0 && lines.length === 0
    for (const line of goods) {
      const bakery = bakeryOf(line, line.hint)
      if (bakery) needed.add(bakery)
      else unknown = true
    }
    const bakeries = unknown ? [...anchorByBakery.keys()] : [...needed]
    result.set(
      order.id,
      bakeries.flatMap((bakery) => {
        const anchorId = anchorByBakery.get(bakery)
        return anchorId ? [anchorId] : []
      }),
    )
  }
  return result
}

function linesFor(
  order: PlannableOrder,
  subscriberById: Map<string, Awaited<ReturnType<typeof listSubscribers>>[number]>,
  eveningOrders: Awaited<ReturnType<typeof listEveningOrders>>,
  shopifyItems: Map<string, ShopifyOrderItem[]>,
  hotelIds: Set<string>,
) {
  const subscription = /^sub:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(order.id)
  if (subscription?.[1] && subscription[2]) {
    const subscriber = subscriberById.get(subscription[1])
    if (!subscriber) return []
    const evening = eveningOrders.get(eveningOrderKey(subscriber.id, subscription[2]))
    const fromPortal = Boolean(evening && evening.length > 0)
    if (hotelIds.has(subscriber.id) && !fromPortal) return []
    const products = fromPortal ? evening ?? [] : subscriber.products
    const hint = fromPortal ? "Kockartz" : bakeryHint(subscriber.comment)
    return products.flatMap((product) => {
      const name = product.name.trim()
      if (!name || product.quantity <= 0 || isFeeOrTip(name)) return []
      return [{ name, article: product.article, hint }]
    })
  }

  return (shopifyItems.get(order.shopifyOrderId) ?? []).flatMap((line) => {
    const name = line.name.trim()
    if (!name || isFeeOrTip(name)) return []
    return [{ name, article: line.sku, hint: "" }]
  })
}

function isFeeOrTip(name: string) {
  return /^(lieferung|delivery|tip|trinkgeld)$/i.test(name.trim())
}

const DAY_BAKERIES = ["Moss", "Kockartz", "Heidbüchel"] as const

export type DayBakeryGoods = Record<(typeof DAY_BAKERIES)[number], { name: string; quantity: number; article: string }[]>

export type RouteCardLine = {
  name: string
  quantity: number
  article: string
  image: string
  bakery: DriverBakery | ""
  addition: boolean
}

export type RouteCardContents = {
  lines: Record<string, RouteCardLine[]>
  deliveredAt: Record<string, string>
}

export async function routeCardContents(day: string): Promise<RouteCardContents> {
  await requireOfficeSession()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { lines: {}, deliveredAt: {} }
  const stops = await listDriverStops(day, { includePostal: true })
  const deliveredAt: Record<string, string> = {}
  for (const stop of stops) {
    if (stop.deliveredAt) deliveredAt[stop.id] = stop.deliveredAt
  }
  return {
    lines: Object.fromEntries(
      stops.map((stop) => [
        stop.id,
        stop.items
          .filter((item) => item.name.trim() && item.quantity > 0)
          .map((item) => ({
            name: item.name,
            quantity: item.quantity,
            article: item.article,
            image: item.image,
            bakery: item.bakery,
            addition: item.addition === true,
          })),
      ]),
    ),
    deliveredAt,
  }
}

export async function bakeryDayGoods(day: string): Promise<
  { ok: true; goods: DayBakeryGoods } | { ok: false; error: string }
> {
  await requireOfficeSession()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "Выберите день доставки." }
  try {
    const stops = await listDriverStops(day)
    const goods = Object.fromEntries(
      DAY_BAKERIES.map((bakery) => {
        const stop = stops.find((item) => item.id.startsWith("pick:") && item.bakery === bakery)
        return [
          bakery,
          (stop?.items ?? []).flatMap((item) =>
            omitFromBakerOrder(item, bakery, day)
              ? []
              : [{ name: item.name, quantity: item.quantity, article: item.article }],
          ),
        ]
      }),
    ) as DayBakeryGoods
    return { ok: true, goods }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Товары не прочитались." }
  }
}
