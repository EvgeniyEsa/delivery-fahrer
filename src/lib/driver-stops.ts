import { kockartzHotelIds, listB2bPortals } from "@/lib/b2b-portals"
import { readClosureStore, subscriberClosedOn } from "@/lib/bakery-closures"
import { dayIsPaused } from "@/lib/subscription-pause"
import { listDeliveryTimes } from "@/lib/delivery-log"
import { listDeliveryReasons } from "@/lib/delivery-reasons"
import { currentEveningLines, deliveryDayLines, eveningOrderKey, listEveningOrderRecords } from "@/lib/evening-orders"
import { readDriverHome, type DriverHome } from "@/lib/driver-home"
import { driverNote } from "@/lib/driver-note"
import { arrangeAroundAnchorsByRoad } from "@/lib/routing"
import { listStoredOrders } from "@/lib/orders"
import { listLocatedPartners } from "@/lib/partners"
import { pickupStops } from "@/lib/partner-stops"
import {
  bakeryFromName,
  bakeryHint,
  catalogNameLookup,
  driverBakeryLookup,
  productPhotoLookup,
  productSkuLookup,
} from "@/lib/product-photos"
import type { DriverBakery } from "@/lib/product-photos"
import { isFlowerLine, isFridayOnlyBread, isFriday, multipliedDelivery, notBakedByHeidbuechel } from "@/lib/delivery-bakeries"
import { bakeryFromArticles, isEggName, normalizeArticle } from "@/lib/product-article"
import { LANDHAUS_SUBSCRIBER_ID, orderChangeIsLate, splitPrintedOrder } from "@/lib/order-changes"
import { listProducts } from "@/lib/products"
import { driverShelf, readBasketLines } from "@/lib/driver-basket"
import { quoteBasket, type QuotedLine } from "@/lib/driver-basket-math"
import { breadIsSliced, breadMergeKey, slicedBreadPrice } from "@/lib/bread-slice-price"
import { expandForBakery } from "@/lib/set-parts"
import { readCancelledOrders } from "@/lib/cancelled-orders"
import { readPostalIds } from "@/lib/postal-shipments"
import { readSkippedTourOrders } from "@/lib/skipped-tour-orders"
import { readRoutePlans } from "@/lib/route-plan-store"
import { subscriptionStops } from "@/lib/route-stops"
import { getShopifyOrderItems, refundedShopifyIds, type ShopifyOrderItem } from "@/lib/shopify"
import {
  readStoredShopifyFacts,
  readStoredShopifyItems,
  storedFactsFor,
  storedItemsFor,
  writeStoredShopifyItems,
} from "@/lib/shopify-facts-store"
import { listSubscribers } from "@/lib/subscribers"
import { customerVisitCount, isNewCustomer, type CustomerVisit } from "@/lib/customer-order-mark"
import { tarasStopId, withTarasStop } from "@/lib/taras-stop"
import type { OrderStatus } from "@/lib/mock-orders"

export type DriverItem = {
  name: string
  quantity: number
  image: string
  amount?: number | null
  price?: number | null
  bakery: DriverBakery | ""
  article: string
  addition?: boolean
}

export type DriverStop = {
  id: string
  number: string
  customer: string
  phone: string
  address: string
  latitude: number | null
  longitude: number | null
  summary: string
  note: string
  noteFromSite?: boolean
  status: OrderStatus
  deliveredAt: string | null
  approachNote?: string
  canComplete: boolean
  bakery: DriverBakery | ""
  items: DriverItem[]
  deliveryPrice: number | null
  postal?: boolean
  newCustomer?: boolean
}

const SUBSCRIPTION_ID = /^sub:([^:]+):/
const PICKUP_ID = /^pick:([^:]+):/

export async function listDriverStops(day: string, options?: { includePostal?: boolean }): Promise<DriverStop[]> {
  const [orders, subscribers, partners, catalog, deliveredAt, home, eveningRecords, portals, closures, savedPlans, postalIds, skipped, cancelled] =
    await Promise.all([
      listStoredOrders(),
      listSubscribers({ published: true }),
      listLocatedPartners(),
      listProducts(),
      listDeliveryTimes(),
      readDriverHome(),
      listEveningOrderRecords(),
      listB2bPortals(),
      readClosureStore(),
      readRoutePlans(),
      readPostalIds(),
      readSkippedTourOrders(),
      readCancelledOrders(),
    ])
  const eveningOrders = new Map(
    [...eveningRecords].map(([key, record]) => [key, currentEveningLines(record)]),
  )
  const portalBakery = new Map(portals.map((portal) => [portal.subscriberId, portal.bakery]))
  const subscriberById = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber]))
  function portalVendor(subscriberId: string) {
    const direct = portalBakery.get(subscriberId)
    if (direct) return direct
    const name = subscriberById.get(subscriberId)?.name.trim().toLocaleLowerCase("ru")
    if (!name) return undefined
    for (const [id, bakery] of portalBakery) {
      const owner = subscriberById.get(id)
      if (owner && owner.name.trim().toLocaleLowerCase("ru") === name) return bakery
    }
    return undefined
  }
  const hotelIds = kockartzHotelIds(portals)
  const photo = productPhotoLookup(catalog)
  const skuOf = productSkuLookup(catalog)
  const nameOf = catalogNameLookup(catalog)
  const bakeryOf = driverBakeryLookup(catalog)
  const priceOf = (article: string, name: string, bakery: string) => {
    const product = catalog.find(
      (item) =>
        item.vendor === bakery &&
        ((article && item.sku.trim() === article) || item.name.trim() === name.replace(/\s+geschnitten$/i, "").trim()),
    )
    return slicedBreadPrice(product?.price ?? null, name)
  }
  const partnerById = new Map(partners.map((partner) => [partner.id, partner]))

  const skippedIds = new Set(skipped.ids)
  const cancelledIds = new Set(cancelled.ids)
  const plannedIds = new Set(savedPlans[day]?.stopIds ?? [])
  const dated = orders.filter(
    (order) =>
      (order.deliveryDate === day || (!order.deliveryDate && plannedIds.has(order.id))) &&
      !skippedIds.has(order.id) &&
      !cancelledIds.has(order.id),
  )
  const shopifyIds = dated.flatMap((order) => (order.shopifyOrderId ? [order.shopifyOrderId] : []))
  let refunded = new Set<string>()
  try {
    refunded = await refundedShopifyIds(shopifyIds)
  } catch (error) {
    console.error("[shopify refund]", error instanceof Error ? error.message : error)
    const facts = storedFactsFor(await readStoredShopifyFacts(), shopifyIds)
    refunded = new Set([...facts].flatMap(([id, fact]) => (fact.refunded ? [id] : [])))
  }
  const todayOrders = dated.filter((order) => !refunded.has(order.shopifyOrderId))
  const todayShopifyIds = todayOrders.flatMap((order) => (order.shopifyOrderId ? [order.shopifyOrderId] : []))
  let shopifyItems = new Map<string, ShopifyOrderItem[]>()
  try {
    shopifyItems = await getShopifyOrderItems(todayShopifyIds)
    void writeStoredShopifyItems(shopifyItems)
  } catch (error) {
    console.error("[driver items]", error instanceof Error ? error.message : error)
    shopifyItems = storedItemsFor(await readStoredShopifyItems(), todayShopifyIds)
  }

  function itemsFor(
    products: Array<{ name: string; quantity: number; article?: string; amount?: number | null }>,
    vendor = "",
  ): DriverItem[] {
    const rows: DriverItem[] = []
    for (const product of products) {
      const name = product.name.trim()
      if (!name || product.quantity <= 0 || isDeliveryFee(name)) continue
      const tip = isTip(name)
      const egg = isEggName(name)
      if (tip || egg) {
        rows.push({
          name: tip ? "Trinkgeld" : name,
          quantity: product.quantity,
          image: egg ? photo({ name, article: product.article }) : "",
          amount: tip ? (product.amount ?? null) : null,
          bakery: "",
          article: egg ? (product.article?.trim() ?? "") : "",
        })
        continue
      }
      const bakery = bakeryOf(product, vendor)
      const article = skuOf({ name, article: product.article, bakery })
      const pieces =
        expandForBakery(
          { name, article, quantity: product.quantity, bakery },
          {
            nameForArticle: nameOf,
            articleForName: (pieceName, pieceBakery) => skuOf({ name: pieceName, bakery: pieceBakery }),
          },
        ) ?? [{ name, article, quantity: product.quantity, bakery }]
      for (const piece of pieces) {
        rows.push({
          name: piece.name,
          quantity: piece.quantity,
          image: photo({ name: piece.name, article: piece.article, vendor: piece.bakery }),
          amount: null,
          price: priceOf(piece.article, piece.name, piece.bakery),
          bakery: piece.bakery,
          article: piece.article,
        })
      }
    }
    return mergeRolls(rows).sort(compareByArticle)
  }

  function linesForStop(
    subscriberId: string,
    orderDay: string,
    products: Array<{ name: string; quantity: number; article?: string; amount?: number | null }>,
    vendor: string,
  ) {
    const hint = vendor || bakeryFromArticles(products)
    if (subscriberId !== LANDHAUS_SUBSCRIBER_ID) return itemsFor(products, hint)
    const versions = eveningRecords.get(eveningOrderKey(subscriberId, orderDay))?.versions ?? []
    if (versions.length === 0) return itemsFor(products, hint)
    const { main, additions } = splitPrintedOrder(orderDay, versions)
    const bakery = portalBakery.get(subscriberId) ?? "Kockartz"
    return [
      ...itemsFor(main, hint || bakery),
      ...itemsFor(additions, hint || bakery).map((item) => ({ ...item, addition: true })),
    ]
  }

  const pickups: DriverStop[] = pickupStops(partners, [day])
    .map((stop): DriverStop => {
      const partnerId = PICKUP_ID.exec(stop.id)?.[1] ?? ""
      const partner = partnerById.get(partnerId)
      return {
        id: stop.id,
        number: stop.number,
        customer: stop.customer,
        phone: stop.phone,
        address: driverAddress(stop.address),
        latitude: stop.latitude,
        longitude: stop.longitude,
        summary: stop.summary,
        note: "",
        status: "pending" as const,
        deliveredAt: deliveredAt.get(stop.id) ?? null,
        canComplete: false,
        bakery: bakeryFromName(stop.customer) || bakeryFromName(partner?.comment ?? ""),
        items: partner ? itemsFor(partner.products, bakeryHint(partner.comment)) : [],
        deliveryPrice: null,
      }
    })

  const subscriptions: DriverStop[] = (await subscriptionStops(subscribers))
    .filter((stop) => stop.deliveryDate === day)
    .flatMap((stop): DriverStop[] => {
      const subscriberId = SUBSCRIPTION_ID.exec(stop.id)?.[1] ?? ""
      const subscriber = subscriberById.get(subscriberId)
      if (!subscriber) return []
      const evening = eveningOrders.get(eveningOrderKey(subscriber.id, day))
      const fromPortal = Boolean(evening && evening.length > 0)
      if (hotelIds.has(subscriber.id) && !fromPortal) return []
      const deliveredLines = deliveryDayLines(evening, subscriber.products)
      return [
        {
          id: stop.id,
          number: stop.number,
          customer: stop.customer,
          phone: stop.phone,
          address: driverAddress(stop.address),
          latitude: subscriber.latitude,
          longitude: subscriber.longitude,
          summary: stop.summary,
          note: driverNote(subscriber.comment),
          status: "pending" as const,
          deliveredAt: deliveredAt.get(stop.id) ?? null,
          canComplete: false,
          bakery: "",
          items: linesForStop(
            subscriber.id,
            day,
            deliveredLines,
            fromPortal
              ? portalVendor(subscriber.id) || bakeryHint(subscriber.comment)
              : bakeryHint(subscriber.comment),
          ),
          deliveryPrice: multipliedDelivery(subscriber.deliveryPrice, deliveredLines),
        },
      ]
    })

  const deliveries: DriverStop[] = todayOrders.map((order): DriverStop => {
    const placedLate = Boolean(order.createdAt && orderChangeIsLate(day, order.createdAt))
    const shopLines = (shopifyItems.get(order.shopifyOrderId) ?? []).map((line: ShopifyOrderItem) => ({
      name: line.name,
      quantity: line.quantity,
      article: line.sku,
      amount: line.amount,
    }))
    const items = itemsFor(shopLines, bakeryFromArticles(shopLines))
    return {
      id: order.id,
      number: order.number,
      customer: order.customer,
      phone: order.phone,
      address: driverAddress(order.address),
      latitude: order.latitude ?? null,
      longitude: order.longitude ?? null,
      summary: "",
      note: driverNote(order.comment),
      noteFromSite: Boolean(order.shopifyOrderId),
      status: order.status,
      deliveredAt: deliveredAt.get(order.id) ?? null,
      canComplete: true,
      bakery: "",
      items: placedLate ? items.map((item) => (item.name === "Trinkgeld" ? item : { ...item, addition: true })) : items,
      deliveryPrice: null,
    }
  })

  const scheduled = new Set(subscriptions.map((stop) => stop.id))
  for (const [key, lines] of eveningOrders) {
    const split = key.lastIndexOf("|")
    const subscriberId = key.slice(0, split)
    const orderDay = key.slice(split + 1)
    if (orderDay !== day || lines.length === 0) continue
    const id = `sub:${subscriberId}:${day}`
    if (scheduled.has(id)) continue
    const subscriber = subscriberById.get(subscriberId)
    if (!subscriber || subscriberClosedOn(subscriber, orderDay, closures) || dayIsPaused(subscriber.pauses, orderDay)) continue
    const added: DriverStop = {
      id,
      number: "Або",
      customer: subscriber.name,
      phone: subscriber.phone,
      address: driverAddress(subscriber.address || "Адрес не указан"),
      latitude: subscriber.latitude,
      longitude: subscriber.longitude,
      summary: "",
      note: driverNote(subscriber.comment),
      status: "pending",
      deliveredAt: deliveredAt.get(id) ?? null,
      canComplete: false,
      bakery: "",
      items: linesForStop(subscriberId, day, lines, portalVendor(subscriberId) || bakeryHint(subscriber.comment)),
      deliveryPrice: multipliedDelivery(subscriber.deliveryPrice, lines),
    }
    subscriptions.push(added)
  }

  const open = deliveries.filter((stop) => stop.status !== "delivered")
  const done = deliveries.filter((stop) => stop.status === "delivered")
  const prepared = withBakeryInvoices(
    [...pickups, ...open, ...subscriptions, ...done],
    nameOf,
    skuOf,
    photo,
    priceOf,
    day,
  )
  const mailed = new Set(postalIds)
  const driving = prepared.filter((stop) => !mailed.has(stop.id))
  const basket = quoteBasket(await readBasketLines(day), driverShelf(catalog))
  const withBasket = (stops: DriverStop[]) => addBasketToPickups(stops, basket.lines, photo)
  const saved = savedPlans[day]
  const route = saved
    ? orderBySavedPlan(driving, saved.stopIds)
    : await arrangeDriverRoute(driving, home)
  const visits = customerVisits(orders, subscribers, cancelledIds, skippedIds)
  const tarasAt = deliveredAt.get(tarasStopId(day)) ?? null
  if (!options?.includePostal) {
    return withApproachNotes(withBasket(withOrderMarks(withTarasStop(route, day, tarasAt) as DriverStop[], visits, day)))
  }
  const seen = new Set(route.map((stop) => stop.id))
  const mailedStops = prepared
    .filter((stop) => mailed.has(stop.id) && !seen.has(stop.id))
    .map((stop) => ({ ...stop, postal: true }))
  return withApproachNotes(
    withBasket(withOrderMarks(withTarasStop([...route, ...mailedStops], day, tarasAt) as DriverStop[], visits, day)),
  )
}

function customerVisits(
  orders: Awaited<ReturnType<typeof listStoredOrders>>,
  subscribers: Awaited<ReturnType<typeof listSubscribers>>,
  cancelledIds: Set<string>,
  skippedIds: Set<string>,
): CustomerVisit[] {
  const visits: CustomerVisit[] = []
  for (const order of orders) {
    if (!order.deliveryDate) continue
    visits.push({
      id: order.id,
      name: order.customer,
      address: order.address,
      day: order.deliveryDate,
      cancelled: cancelledIds.has(order.id) || skippedIds.has(order.id),
    })
  }
  for (const subscriber of subscribers) {
    if (subscriber.archivedAt) continue
    for (const deliveryDate of subscriber.deliveryDates) {
      visits.push({
        id: `sub:${subscriber.id}:${deliveryDate}`,
        name: subscriber.name,
        address: subscriber.address,
        day: deliveryDate,
      })
    }
  }
  return visits
}

function withOrderMarks(stops: DriverStop[], visits: readonly CustomerVisit[], day: string): DriverStop[] {
  return stops.map((stop) => {
    if (stop.id.startsWith("pick:") || stop.id.startsWith("self:") || stop.id.startsWith("taras:")) {
      return { ...stop, newCustomer: false }
    }
    const count = customerVisitCount(
      visits,
      { id: stop.id, name: stop.customer, address: stop.address, day },
      day,
    )
    return { ...stop, newCustomer: isNewCustomer(count) }
  })
}

async function withApproachNotes(stops: DriverStop[]) {
  let reasons = new Map<string, string>()
  try {
    reasons = await listDeliveryReasons()
  } catch {
    return stops
  }
  if (reasons.size === 0) return stops
  return stops.map((stop) => {
    const approachNote = reasons.get(stop.id)
    return approachNote ? { ...stop, approachNote } : stop
  })
}

function addBasketToPickups(
  stops: DriverStop[],
  lines: readonly QuotedLine[],
  photo: (input: { name: string; article?: string; vendor?: string }) => string,
) {
  if (lines.length === 0) return stops
  return stops.map((stop) => {
    if (!stop.id.startsWith("pick:") || !stop.bakery) return stop
    const extra = lines.filter((line) => line.bakery === stop.bakery)
    if (extra.length === 0) return stop
    const items = stop.items.map((item) => ({ ...item }))
    for (const line of extra) {
      const found = line.sku ? items.find((item) => item.article === line.sku && item.bakery === line.bakery) : undefined
      if (found) found.quantity += line.quantity
      else {
        items.push({
          name: line.name,
          quantity: line.quantity,
          image: photo({ name: line.name, article: line.sku, vendor: line.bakery }),
          amount: null,
          bakery: line.bakery,
          article: line.sku,
        })
      }
    }
    items.sort(compareByArticle)
    return { ...stop, items }
  })
}

/** Extra stops, including Nachbestellung, stay on the route after delivery and keep deliveredAt. */
function orderBySavedPlan(stops: DriverStop[], stopIds: string[]) {
  const byId = new Map(stops.map((stop) => [stop.id, stop]))
  const used = new Set<string>()
  const ordered: DriverStop[] = []
  for (const id of stopIds) {
    const stop = byId.get(id)
    if (!stop || used.has(stop.id)) continue
    used.add(stop.id)
    ordered.push(stop)
  }
  const extra = stops.filter((stop) => !used.has(stop.id))
  return insertKeptStops(ordered, extra)
}

function insertKeptStops(ordered: DriverStop[], extra: DriverStop[]) {
  const route = [...ordered]
  const unlocated: DriverStop[] = []
  for (const stop of extra) {
    if (!hasKeptPoint(stop)) {
      unlocated.push(stop)
      continue
    }
    const index = nearestKeptGap(route, stop)
    if (index == null) route.push(stop)
    else route.splice(index, 0, stop)
  }
  return [...route, ...unlocated]
}

function nearestKeptGap(
  route: DriverStop[],
  stop: DriverStop & { latitude: number; longitude: number },
) {
  let bestAt: number | null = null
  let best = Number.POSITIVE_INFINITY
  for (let index = 0; index < route.length - 1; index += 1) {
    const before = route[index]
    const after = route[index + 1]
    if (!before || !after || !hasKeptPoint(before) || !hasKeptPoint(after)) continue
    const hook = legMeters(before, stop) + legMeters(stop, after)
    if (hook < best) {
      best = hook
      bestAt = index + 1
    }
  }
  return bestAt
}

function hasKeptPoint(
  stop: { latitude: number | null; longitude: number | null },
): stop is { latitude: number; longitude: number } {
  return typeof stop.latitude === "number" && typeof stop.longitude === "number"
}

function legMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
) {
  const earth = 6_371_000
  const radians = Math.PI / 180
  const lat1 = from.latitude * radians
  const lat2 = to.latitude * radians
  const dLat = (to.latitude - from.latitude) * radians
  const dLon = (to.longitude - from.longitude) * radians
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(h)))
}

function withBakeryInvoices(
  stops: DriverStop[],
  catalogName: (article: string, bakery: string) => string,
  articleForName: (input: { name: string; article?: string; bakery?: string }) => string,
  photo: (input: { name: string; article?: string; vendor?: string }) => string,
  priceOf: (article: string, name: string, bakery: string) => number | null,
  deliveryDay: string,
) {
  const totals = new Map<DriverBakery, Map<string, DriverItem>>()
  const extras = new Map<DriverBakery, Map<string, DriverItem>>()
  const eggs = new Map<string, DriverItem>()
  for (const stop of stops) {
    if (stop.id.startsWith("pick:")) continue
    for (const item of stop.items) {
      if (item.name === "Trinkgeld") continue
      if (isEggName(item.name)) {
        const key = item.name.toLocaleLowerCase("de-DE")
        const current = eggs.get(key)
        if (current) current.quantity += item.quantity
        else {
          eggs.set(key, {
            name: item.name,
            quantity: item.quantity,
            image: item.image || photo({ name: item.name, article: item.article }),
            amount: null,
            bakery: "",
            article: item.article,
          })
        }
        continue
      }
      const pieces =
        expandForBakery(item, {
          nameForArticle: catalogName,
          articleForName: (name, bakery) => articleForName({ name, bakery }),
        }) ?? [item]
      for (const piece of pieces) {
        if (!piece.bakery) continue
        if (isFlowerLine(piece.name) || (piece.bakery === "Heidbüchel" && notBakedByHeidbuechel(piece.name))) continue
        if (isFridayOnlyBread(piece) && !isFriday(deliveryDay)) continue
        const rows = (item.addition ? extras : totals).get(piece.bakery) ?? new Map()
        const label = piece.article ? catalogName(piece.article, piece.bakery) : ""
        const key = breadMergeKey(piece.bakery, piece.article, piece.name)
        const current = rows.get(key)
        if (current) {
          current.quantity += piece.quantity
          if (!current.article) current.article = piece.article
        } else {
          rows.set(key, {
            name: breadIsSliced(piece.name) ? piece.name : label || piece.name,
            quantity: piece.quantity,
            image: photo({ name: piece.name, article: piece.article, vendor: piece.bakery }),
            amount: null,
            price: priceOf(piece.article, piece.name, piece.bakery),
            bakery: piece.bakery,
            article: piece.article,
          })
        }
        ;(item.addition ? extras : totals).set(piece.bakery, rows)
      }
    }
  }

  return stops.map((stop) => {
    if (!stop.id.startsWith("pick:") || !stop.bakery) return stop
    const items = [...(totals.get(stop.bakery)?.values() ?? [])].sort(compareByArticle)
    if (stop.bakery === "Heidbüchel") {
      items.push(...[...eggs.values()].sort((left, right) => left.name.localeCompare(right.name, "de")))
    }
    items.push(
      ...[...(extras.get(stop.bakery)?.values() ?? [])]
        .sort(compareByArticle)
        .map((item) => ({ ...item, addition: true })),
    )
    return { ...stop, items }
  })
}

function mergeRolls(rows: DriverItem[]) {
  const merged = new Map<string, DriverItem>()
  for (const row of rows) {
    const key = breadMergeKey(row.bakery, row.article ? normalizeArticle(row.article) : "", row.name)
    const current = merged.get(key)
    if (current) current.quantity += row.quantity
    else merged.set(key, { ...row })
  }
  return [...merged.values()]
}

function compareByArticle(left: DriverItem, right: DriverItem) {
  const leftKey = articleKey(left.article)
  const rightKey = articleKey(right.article)
  if (leftKey.group !== rightKey.group) return leftKey.group - rightKey.group
  if (leftKey.letter !== rightKey.letter) return leftKey.letter.localeCompare(rightKey.letter)
  if (leftKey.number !== rightKey.number) return leftKey.number - rightKey.number
  const suffix = leftKey.suffix.localeCompare(rightKey.suffix, "de", { numeric: true })
  if (suffix !== 0) return suffix
  return left.name.localeCompare(right.name, "de")
}

function articleKey(article: string) {
  const compact = normalizeArticle(article).replaceAll(" ", "")
  const match = compact.match(/^([A-Za-z])(\d+)(.*)$/)
  if (!compact) return { group: 2, letter: "", number: 0, suffix: "" }
  if (!match?.[1] || !match[2]) return { group: 1, letter: "", number: 0, suffix: compact }
  return {
    group: 0,
    letter: match[1],
    number: Number(match[2]),
    suffix: match[3] ?? "",
  }
}

async function arrangeDriverRoute(stops: DriverStop[], home: DriverHome) {
  const finished = stops
    .filter(isDelivered)
    .sort((left, right) => (left.deliveredAt ?? "").localeCompare(right.deliveredAt ?? ""))
  const pending = stops.filter((stop) => !isDelivered(stop))
  const anchors = pending.filter(isLocated).filter((stop) => stop.id.startsWith("pick:"))
  const visitors = pending.filter(isLocated).filter((stop) => !stop.id.startsWith("pick:"))
  const unlocated = pending.filter(
    (stop) => stop.latitude == null || stop.longitude == null,
  )
  const anchorByBakery = new Map(
    anchors.flatMap((stop) => (stop.bakery ? [[stop.bakery, stop.id] as const] : [])),
  )
  const end =
    home.latitude != null && home.longitude != null
      ? {
          id: "home",
          address: home.address,
          latitude: home.latitude,
          longitude: home.longitude,
        }
      : null
  const ordered = await arrangeAroundAnchorsByRoad(
    anchors,
    visitors.map((stop) => ({
      id: stop.id,
      address: stop.address,
      latitude: stop.latitude ?? 0,
      longitude: stop.longitude ?? 0,
      afterAnchorIds: pickupIdsBefore(stop, anchorByBakery),
    })),
    end,
  )
  const byId = new Map(pending.map((stop) => [stop.id, stop]))

  return [
    ...ordered.flatMap((stop) => {
      const found = byId.get(stop.id)
      return found ? [found] : []
    }),
    ...unlocated,
    ...finished,
  ]
}

function pickupIdsBefore(stop: DriverStop, anchorByBakery: Map<DriverBakery, string>) {
  const needed = bakeriesOn(stop)
  const bakeries = needed.length > 0 ? needed : [...anchorByBakery.keys()]
  return bakeries.flatMap((bakery) => {
    const anchorId = anchorByBakery.get(bakery)
    return anchorId ? [anchorId] : []
  })
}

function bakeriesOn(stop: DriverStop) {
  const names = new Set<DriverBakery>()
  let unknown = false
  if (stop.bakery) names.add(stop.bakery)
  for (const item of stop.items) {
    if (item.name === "Trinkgeld" || isDeliveryFee(item.name) || isEggName(item.name)) continue
    if (item.bakery) names.add(item.bakery)
    else unknown = true
  }
  if (unknown) return []
  return [...names]
}

function isLocated(stop: DriverStop): stop is DriverStop & { latitude: number; longitude: number } {
  return typeof stop.latitude === "number" && typeof stop.longitude === "number"
}

function isDelivered(stop: DriverStop) {
  return Boolean(stop.deliveredAt) || (stop.canComplete && stop.status === "delivered")
}

function driverAddress(address: string) {
  return address
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && !/^(germany|deutschland|германия)$/i.test(part))
    .join(", ")
}

function isDeliveryFee(name: string) {
  return /^(lieferung|delivery)$/i.test(name)
}

function isTip(name: string) {
  return /^(tip|trinkgeld)$/i.test(name)
}
