import path from "node:path"

import { addDays, todayInBerlin } from "@/lib/delivery-date"
import { closedBakeriesOn, readClosureStore } from "@/lib/bakery-closures"
import { eveningOrderKey, listEveningOrderRecords, currentEveningLines, deliveryDayLines, type EveningLine } from "@/lib/evening-orders"
import { slipCorrectedToZero, zeroedSlipLines } from "@/lib/corrected-slip"
import { mossNextDeliveryDay, mossOrderDeadline } from "@/lib/moss-orders"
import { clientOrderStillOpen, diffOrderLines, type ClientBakery } from "@/lib/order-changes"
import { breadCanSlice, lineBakery, lineMatchesRoll, ORDER_BAKERIES } from "@/lib/delivery-bakeries"
import { nameLoginAllowed } from "@/lib/b2b-name-login"
import { portalDeadlineHour } from "@/lib/portal-deadline"
import { portalGroupOrder } from "@/lib/portal-groups"
import { slicedBreadPrice } from "@/lib/bread-slice-price"
import { catalogCustomerPrice } from "@/lib/b2c-price"
import { portalEggUnitPrice } from "@/lib/portal-egg-price"
import { listProducts } from "@/lib/products"
import { readDataText } from "@/lib/stored-json"
import { listSubscribers } from "@/lib/subscribers"
import { dayIsPaused, mergePauses } from "@/lib/subscription-pause"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("b2b-portals.json")

export type PortalBakery = "Heidbüchel" | "Kockartz" | "Moss"

export type B2bPortal = {
  token: string
  subscriberId: string
  bakery: PortalBakery
}

export type PortalProduct = {
  id: string
  sku: string
  name: string
  image: string
  group: string
  price: number | null
  bakery: ClientBakery
}

export type PortalNoteLine = {
  name: string
  quantity: number
  unitPrice: number | null
  bakery?: string
  image?: string
}

const KOCKARTZ_GROUPS = ["Brötchen", "Croissant", "Brot", "Baguette", "Fladen"]

export async function listB2bPortals(): Promise<B2bPortal[]> {
  try {
    const parsed = JSON.parse(await readDataText("b2b-portals.json")) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return []
      const portal = item as Partial<B2bPortal>
      const token = typeof portal.token === "string" ? portal.token.trim() : ""
      const subscriberId = typeof portal.subscriberId === "string" ? portal.subscriberId.trim() : ""
      const bakery =
        portal.bakery === "Heidbüchel" || portal.bakery === "Moss" || portal.bakery === "Kockartz"
          ? portal.bakery
          : ""
      if (!token || !subscriberId || !bakery) return []
      return [{ token, subscriberId, bakery }]
    })
  } catch {
    return []
  }
}

export function kockartzHotelIds(portals: B2bPortal[]) {
  return new Set(
    portals.filter((portal) => portal.bakery === "Kockartz").map((portal) => portal.subscriberId),
  )
}

export async function portalByToken(token: string) {
  const portals = await listB2bPortals()
  return portals.find((portal) => portal.token === token) ?? null
}

export function tomorrowInBerlin() {
  return addDays(todayInBerlin(), 1)
}

export function portalOrderBounds() {
  const today = todayInBerlin()
  const horizon = addYears(today, 1)
  const [year, month] = horizon.split("-").map(Number)
  if (!year || !month) return { min: today, max: horizon }
  const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { min: today, max: `${horizon.slice(0, 7)}-${String(endDay).padStart(2, "0")}` }
}

function addYears(isoDate: string, years: number) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  const target = new Date(Date.UTC(year + years, month - 1, day))
  if (target.getUTCMonth() !== month - 1) {
    const end = new Date(Date.UTC(year + years, month, 0))
    return `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, "0")}-${String(end.getUTCDate()).padStart(2, "0")}`
  }
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(target.getUTCDate()).padStart(2, "0")}`
}

export async function portalDayClosed(isoDate: string, bakery: PortalBakery = "Kockartz") {
  return clientBakeryClosed(isoDate, bakery)
}

export async function clientBakeryClosed(isoDate: string, bakery: ClientBakery) {
  const closed = closedBakeriesOn(isoDate, await readClosureStore())
  const code = bakery === "Heidbüchel" ? "H" : bakery === "Moss" ? "M" : "K"
  return closed.has(code)
}

export async function bakeryAcceptsOrder(bakery: ClientBakery, day: string, subscriberId = "", now = new Date()) {
  if (await clientBakeryClosed(day, bakery)) return false
  if (bakery === "Heidbüchel") return clientOrderStillOpen(bakery, day, now, subscriberId)
  return portalOrderStillOpen(bakery, day, now, subscriberId)
}

export async function openOrderBakeries(day: string, subscriberId = "", now = new Date()) {
  const open: ClientBakery[] = []
  for (const bakery of ORDER_BAKERIES) {
    if (await bakeryAcceptsOrder(bakery, day, subscriberId, now)) open.push(bakery)
  }
  return open
}

export function bakeryClosedText(bakery: ClientBakery, day: string, now = new Date(), subscriberId = "") {
  if (bakery === "Moss") return portalClosedMessage("Moss", day, "", now)
  return `${bakery}: Die Bestellung muss bis ${orderCutoff(subscriberId)} Uhr am Vortag eingehen. Die Zeit ist vorbei.`
}

export function portalPlacementClosed(_bakery: PortalBakery, _isoDay: string) {
  return false
}

export function portalOrderStillOpen(
  bakery: PortalBakery,
  deliveryDay: string,
  now = new Date(),
  subscriberId = "",
) {
  return clientOrderStillOpen(bakery, deliveryDay, now, subscriberId)
}

export async function portalOrderDayAllowed(isoDate: string, bakery: PortalBakery = "Kockartz") {
  const { min, max } = portalOrderBounds()
  return /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && isoDate >= min && isoDate <= max && !(await portalDayClosed(isoDate, bakery))
}

export async function defaultPortalOrderDay(bakery: PortalBakery = "Kockartz") {
  const tomorrow = tomorrowInBerlin()
  const { max } = portalOrderBounds()
  if (bakery === "Moss") {
    for (let day = tomorrow; day <= max; day = addDays(day, 1)) {
      if ((await portalOrderDayAllowed(day, bakery)) && clientOrderStillOpen("Moss", day)) return day
    }
  }
  if (await portalOrderDayAllowed(tomorrow, bakery)) return tomorrow
  for (let day = tomorrow; day <= max; day = addDays(day, 1)) {
    if (await portalOrderDayAllowed(day, bakery)) return day
  }
  return tomorrow
}

export async function chosenPortalOrderDay(requested: string | undefined, bakery: PortalBakery = "Kockartz") {
  if (requested && (await portalOrderDayAllowed(requested, bakery))) return requested
  return defaultPortalOrderDay(bakery)
}

export function portalOrderHint(bakery: PortalBakery, day: string, subscriberId = "") {
  if (bakery === "Moss") {
    const deadline = formatPortalDay(mossOrderDeadline(day))
    return `Datum wählen, bis zu einem Jahr im Voraus. Änderungen sind bis 11:45 Uhr am ${deadline || "Bestelltag"} möglich.`
  }
  return `Datum wählen, bis zu einem Jahr im Voraus. Änderungen sind bis ${orderCutoff(subscriberId)} Uhr am Vortag möglich.`
}

export function portalClosedMessage(bakery: PortalBakery, day: string, _subscriberId = "", now = new Date()) {
  if (bakery === "Moss") {
    const next = formatPortalDay(mossNextDeliveryDay(now))
    if (next) return `Der nächste mögliche Liefertag ist ${next}.`
    const deadline = formatPortalDay(mossOrderDeadline(day))
    return `Die Bestellung muss bis 11:45 Uhr am ${deadline || "Bestelltag"} eingehen. Die Zeit ist vorbei.`
  }
  return `Die Bestellung muss bis ${orderCutoff(_subscriberId)} Uhr am Vortag eingehen. Die Zeit ist vorbei.`
}

function orderCutoff(subscriberId: string) {
  const own = portalDeadlineHour(subscriberId)
  if (own != null) return `${String(own).padStart(2, "0")}:00`
  return nameLoginAllowed(subscriberId) ? "16:00" : "21:00"
}

export function formatPortalDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)))
}

const LIEFERSCHEIN_MARK: Record<string, string> = {
  "f95481a9-ec47-4a79-8136-0a4fef277b7f": "B",
  "957e1f2d-d8f7-43de-869b-d508ecdbd53f": "L",
}

export function lieferscheinMark(subscriberId: string) {
  return LIEFERSCHEIN_MARK[subscriberId] ?? ""
}

export const COWORK_SUBSCRIBER_ID = "a2274396-1c7c-405e-ad83-c924214d485d"
const COWORK_SLIP_FROM = "2026-12-01"

export function portalSlipNumber(subscriberId: string, isoDate: string, orderedDays: string[] = []) {
  if (subscriberId === COWORK_SUBSCRIBER_ID && isoDate >= COWORK_SLIP_FROM) {
    const year = isoDate.slice(0, 4)
    const before = new Set(
      orderedDays.filter(
        (day) =>
          /^\d{4}-\d{2}-\d{2}$/.test(day) &&
          day >= COWORK_SLIP_FROM &&
          day < isoDate &&
          day.slice(0, 4) === year,
      ),
    )
    return `${year.slice(2)}/${before.size + 1}`
  }
  return lieferscheinNumber(isoDate, lieferscheinMark(subscriberId))
}

export function lieferscheinNumber(isoDate: string, mark = "") {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null
  const start = Date.UTC(year, 0, 1)
  const current = Date.UTC(year, month - 1, day)
  const dayOfYear = Math.round((current - start) / 86_400_000) + 1
  if (dayOfYear < 1 || dayOfYear > 366) return null
  // 28 Nov 2026 is slip 318, fourteen behind the calendar day. The rest of 2026 follows.
  const number = year === 2026 ? dayOfYear - 14 : dayOfYear
  if (number < 1 || number > 366) return null
  const yearLabel = String(year % 100).padStart(2, "0")
  const label = `${yearLabel}/${String(number).padStart(3, "0")}`
  const letter = mark.trim().toUpperCase()
  return letter ? `${label} ${letter}` : label
}

function clientName(value: string) {
  return value.trim().toLocaleLowerCase("ru")
}

function clientAddress(value: string) {
  return value.trim().toLocaleLowerCase("ru")
}

function samePortalClient(
  left: { name: string; address: string },
  right: { name: string; address: string },
) {
  return clientName(left.name) === clientName(right.name) && clientAddress(left.address) === clientAddress(right.address)
}

async function portalNamedCards(subscriberId: string) {
  const subscribers = await listSubscribers()
  const anchor = subscribers.find((item) => item.id === subscriberId && !item.archivedAt)
  if (!anchor) return []
  const name = clientName(anchor.name)
  return subscribers.filter((item) => !item.archivedAt && clientName(item.name) === name)
}

function cardsByAddress(cards: Awaited<ReturnType<typeof portalNamedCards>>) {
  const groups = new Map<string, typeof cards>()
  for (const card of cards) {
    const key = clientAddress(card.address)
    const group = groups.get(key) ?? []
    group.push(card)
    groups.set(key, group)
  }
  return [...groups.values()]
}

export async function aboHousehold(subscriberId: string) {
  const anchor = await portalSubscriber(subscriberId)
  const related = (await portalClientCards(subscriberId)).filter(
    (card) => !anchor || card.segment === anchor.segment,
  )
  const cards = related.length > 0 ? related : anchor ? [anchor] : []
  const orders = await listEveningOrderRecords()
  const ordered = new Set<string>()
  for (const card of cards) {
    for (const day of card.deliveryDates) ordered.add(day)
    const prefix = `${card.id}|`
    for (const [key, record] of orders) {
      if (!key.startsWith(prefix)) continue
      const day = key.slice(prefix.length)
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && currentEveningLines(record).length > 0) ordered.add(day)
    }
  }
  return {
    ids: cards.map((card) => card.id),
    ordered: [...ordered].sort(),
    pauses: mergePauses(cards.flatMap((card) => card.pauses ?? [])),
    deliveryPrice: Object.fromEntries(cards.map((card) => [card.id, card.deliveryPrice])),
  }
}

async function portalClientCards(subscriberId: string) {
  const subscribers = await listSubscribers()
  const anchor = subscribers.find((item) => item.id === subscriberId && !item.archivedAt)
  if (!anchor) return []
  return subscribers.filter((item) => !item.archivedAt && samePortalClient(item, anchor))
}

function standingLines(products: { name: string; quantity: number; article: string }[]): EveningLine[] {
  return products
    .filter((product) => product.quantity > 0 && product.name.trim())
    .map((product) => ({
      name: product.name.trim(),
      quantity: product.quantity,
      article: product.article.trim(),
    }))
}

function orderVersions(record: { versions: { at: string | null; lines: EveningLine[] }[] } | undefined) {
  return (record?.versions ?? []).map((version) => ({
    at: version.at,
    lines: version.lines.map(({ name, quantity }) => ({ name, quantity })),
  }))
}

function dayOrderFrom(
  cards: Awaited<ReturnType<typeof portalClientCards>>,
  orders: Awaited<ReturnType<typeof listEveningOrderRecords>>,
  day: string,
  fallbackId: string,
) {
  const standing = cards
    .filter((card) => card.deliveryDates.includes(day))
    .sort((left, right) => left.deliveryDates.length - right.deliveryDates.length)
  const changed = cards.filter((card) => orders.has(eveningOrderKey(card.id, day)))
  const owner = standing.find((card) => changed.includes(card)) ?? changed[0] ?? standing[0] ?? null
  const record = owner ? orders.get(eveningOrderKey(owner.id, day)) : undefined
  const lines = deliveryDayLines(
    record ? currentEveningLines(record) : undefined,
    standingLines(owner?.products ?? []),
  )
  return {
    subscriberId: owner?.id ?? fallbackId,
    lines,
    versions: versionsWithStanding(orderVersions(record), owner, day),
  }
}

function versionsWithStanding(
  versions: { at: string | null; lines: { name: string; quantity: number }[] }[],
  owner: { deliveryDates: string[]; products: { name: string; quantity: number; article: string }[] } | null,
  day: string,
) {
  const first = versions[0]
  if (!owner || !first?.at || !owner.deliveryDates.includes(day)) return versions
  const standing = standingLines(owner.products).map(({ name, quantity }) => ({ name, quantity }))
  if (standing.length === 0 || diffOrderLines(standing, first.lines).length === 0) return versions
  return [{ at: null, lines: standing }, ...versions]
}

export async function portalDayOrder(subscriberId: string, day: string) {
  return dayOrderFrom(
    await portalClientCards(subscriberId),
    await listEveningOrderRecords(),
    day,
    subscriberId,
  )
}

export type PortalAddressOrder = {
  subscriberId: string
  address: string
  lines: EveningLine[]
  versions: { at: string | null; lines: { name: string; quantity: number }[] }[]
}

export async function portalAddressOrders(subscriberId: string, day: string): Promise<PortalAddressOrder[]> {
  const groups = cardsByAddress(await portalNamedCards(subscriberId))
  if (groups.length < 2) return []
  const orders = await listEveningOrderRecords()
  return groups
    .map((cards) => {
      const fallbackId = cards[0]?.id ?? subscriberId
      const order = dayOrderFrom(cards, orders, day, fallbackId)
      const owner = cards.find((card) => card.id === order.subscriberId) ?? cards[0]
      return {
        subscriberId: order.subscriberId,
        address: owner?.address ?? "",
        lines: order.lines,
        versions: order.versions,
      }
    })
    .sort((left, right) => left.address.localeCompare(right.address, "de"))
}

export async function portalLieferscheine(subscriberId: string) {
  const orders = await listEveningOrderRecords()
  const notes = cardsByAddress(await portalNamedCards(subscriberId)).flatMap((cards) => {
    const days = new Set<string>()
    for (const card of cards) {
      for (const day of card.deliveryDates) {
        if (!dayIsPaused(card.pauses, day)) days.add(day)
      }
      const prefix = `${card.id}|`
      for (const [key, record] of orders) {
        if (!key.startsWith(prefix)) continue
        const day = key.slice(prefix.length)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
        const cleared = slipCorrectedToZero(orderVersions(record))
        if (cleared || (currentEveningLines(record).length > 0 && !dayIsPaused(card.pauses, day))) {
          days.add(day)
        }
      }
    }
    return [...days].flatMap((day) => {
      const order = dayOrderFrom(cards, orders, day, cards[0]?.id ?? subscriberId)
      const cleared = slipCorrectedToZero(order.versions)
      if (order.lines.length === 0 && !cleared) return []
      const owner = cards.find((card) => card.id === order.subscriberId)
      const lines = cleared
        ? zeroedSlipLines(order.versions).map((line) => ({ name: line.name, article: "", quantity: 0 }))
        : order.lines
      return [
        {
          day,
          subscriberId: order.subscriberId,
          address: owner?.address ?? "",
          lines,
          versions:
            order.versions.length > 0
              ? order.versions
              : [{ at: null, lines: order.lines.map(({ name, quantity }) => ({ name, quantity })) }],
        },
      ]
    })
  })
  return notes.sort(
    (left, right) => right.day.localeCompare(left.day) || left.address.localeCompare(right.address, "de"),
  )
}

export async function portalRolls(bakery: B2bPortal["bakery"], subscriberId = ""): Promise<PortalProduct[]> {
  return withClientBreads(rollsFromCatalog(await listProducts(), bakery), bakery, subscriberId)
}

export async function catalogRolls(subscriberId = ""): Promise<PortalProduct[]> {
  const catalog = await listProducts()
  return [
    ...withClientBreads(rollsFromCatalog(catalog, "Heidbüchel"), "Heidbüchel", subscriberId),
    ...rollsFromCatalog(catalog, "Moss"),
    ...rollsFromCatalog(catalog, "Kockartz"),
  ]
}

const CLIENT_BREADS: Record<string, PortalProduct[]> = {
  "242512d8-66b1-4306-a124-f0c1aed74b72": [
    clientBread("roggensonnenblumenbrot-kasten", "Roggensonnenblumenbrot Kasten"),
    clientBread("frankenlaib", "Frankenlaib 500g"),
    clientBread("weissbrot-1000", "Weissbrot 1000"),
    clientBread("weck-mit-rosinen", "Weck mit Rosinen 500g", 5),
  ],
}

function clientBread(id: string, name: string, price: number | null = null): PortalProduct {
  return {
    id: `missionshaus:${id}`,
    sku: `H-${id}`,
    name,
    image: "",
    group: "Brot",
    price,
    bakery: "Heidbüchel",
  }
}

function withClientBreads(rolls: PortalProduct[], bakery: ClientBakery, subscriberId: string) {
  if (bakery !== "Heidbüchel" || !nameLoginAllowed(subscriberId)) return rolls
  const extras = (CLIENT_BREADS[subscriberId] ?? []).filter(
    (extra) => !rolls.some((roll) => roll.name === extra.name && roll.bakery === extra.bakery),
  )
  if (extras.length === 0) return rolls
  const ohne = rolls.find((roll) => /weck ohne rosinen/i.test(roll.name) && roll.image)
  const prepared = extras.map((extra) =>
    ohne && /weck mit rosinen/i.test(extra.name) ? { ...extra, image: ohne.image } : extra,
  )
  return sitAfter(
    [...rolls, ...prepared].sort(
      (left, right) =>
        portalGroupOrder(left.group, bakery) - portalGroupOrder(right.group, bakery) ||
        articleNumber(left.sku) - articleNumber(right.sku) ||
        left.name.localeCompare(right.name, "de"),
    ),
    /weck ohne rosinen/i,
    /weck mit rosinen/i,
  )
}

function sitAfter(rolls: PortalProduct[], anchor: RegExp, follower: RegExp) {
  const from = rolls.findIndex((roll) => follower.test(roll.name))
  const to = rolls.findIndex((roll) => anchor.test(roll.name))
  if (from < 0 || to < 0 || from === to + 1) return rolls
  const next = rolls.slice()
  const [item] = next.splice(from, 1)
  const anchorAt = next.findIndex((roll) => anchor.test(roll.name))
  next.splice(anchorAt + 1, 0, item!)
  return next
}

function rollsFromCatalog(
  catalog: Awaited<ReturnType<typeof listProducts>>,
  bakery: ClientBakery,
): PortalProduct[] {
  return catalog
    .flatMap((product) => {
      if (product.vendor !== bakery || tooSlowToCollect(product.name)) return []
      const name = product.name.trim()
      if (!name) return []
      if (bakery === "Heidbüchel" && product.type === "Printen") return []
      if (product.type === "Blumen" && bakery !== "Heidbüchel") return []
      const sku = product.sku.trim()
      if (bakery === "Kockartz") {
        const group = KOCKARTZ_GROUPS.find((item) => item === product.type) ?? ""
        if (!group || !sku || isSet(product) || (group !== "Brot" && product.status !== "active")) return []
        return [portalProduct(product, sku, name, group, bakery)]
      }
      const group = product.type === "Blumen" ? "Blumen" : product.type.trim() || "Weitere"
      return [portalProduct(product, sku, name, group, bakery)]
    })
    .sort(
      (left, right) =>
        portalGroupOrder(left.group, bakery) - portalGroupOrder(right.group, bakery) ||
        articleNumber(left.sku) - articleNumber(right.sku) ||
        left.name.localeCompare(right.name, "de"),
    )
}

function portalProduct(
  product: { id: string; image: string; price: number | null },
  sku: string,
  name: string,
  group: string,
  bakery: ClientBakery,
): PortalProduct {
  return {
    id: product.id,
    sku,
    name,
    image: product.image,
    group,
    price: catalogCustomerPrice(product.price),
    bakery,
  }
}

export function portalNote(products: PortalProduct[], lines: EveningLine[]): PortalNoteLine[] {
  const used = new Set<number>()
  const note: PortalNoteLine[] = []
  for (const line of lines) {
    const index = products.findIndex((product, productIndex) => {
      if (used.has(productIndex)) return false
      return lineMatchesRoll(line.name, product.name) && product.sku === line.article
    })
    const eggPrice = portalEggUnitPrice(line.name)
    const named =
      index === -1 && eggPrice == null
        ? products.findIndex((product, productIndex) => {
            if (used.has(productIndex)) return false
            return lineMatchesRoll(line.name, product.name)
          })
        : index
    const fallback =
      named === -1 && eggPrice == null
        ? products.findIndex(
            (product, productIndex) => !used.has(productIndex) && product.sku === line.article,
          )
        : named
    if (fallback !== -1) used.add(fallback)
    const matched = fallback === -1 ? null : products[fallback]
    const bakery = matched?.bakery || lineBakery(line)
    note.push({
      name: line.name,
      quantity: line.quantity,
      unitPrice: eggPrice ?? slicedBreadPrice(matched?.price ?? null, line.name),
      bakery: bakery || undefined,
    })
  }
  return note
}

export function portalSavedQuantities(products: PortalProduct[], lines: EveningLine[]) {
  const saved: Record<string, number> = {}
  const used = new Set<number>()
  for (const product of products) {
    const sameSku = products.filter((item) => item.sku === product.sku).length
    const index = lines.findIndex((line, lineIndex) => {
      if (used.has(lineIndex)) return false
      if (line.article === product.sku && lineMatchesRoll(line.name, product.name)) return true
      return sameSku === 1 && line.article === product.sku
    })
    if (index === -1) continue
    used.add(index)
    saved[product.id] = lines[index]?.quantity ?? 0
  }
  return saved
}

export function portalSavedSlices(products: PortalProduct[], lines: EveningLine[]) {
  const slices: Record<string, boolean> = {}
  const used = new Set<number>()
  for (const product of products) {
    if (!breadCanSlice(product)) continue
    const sameSku = products.filter((item) => item.sku === product.sku).length
    const index = lines.findIndex((line, lineIndex) => {
      if (used.has(lineIndex)) return false
      if (line.article === product.sku && lineMatchesRoll(line.name, product.name)) return true
      return sameSku === 1 && line.article === product.sku
    })
    if (index === -1) continue
    used.add(index)
    if (/\bgeschnitten\b/i.test(lines[index]?.name ?? "") && !/\bgeschnitten\b/i.test(product.name)) {
      slices[product.id] = true
    }
  }
  return slices
}

export async function portalOrder(subscriberId: string, day: string) {
  const orders = await listEveningOrderRecords()
  return currentEveningLines(orders.get(eveningOrderKey(subscriberId, day)))
}

export async function portalOrderVersions(subscriberId: string, day: string) {
  const orders = await listEveningOrderRecords()
  const record = orders.get(eveningOrderKey(subscriberId, day))
  return (record?.versions ?? []).map((version) => ({
    at: version.at,
    lines: version.lines.map(({ name, quantity }) => ({ name, quantity })),
  }))
}

export async function portalSubscriber(subscriberId: string) {
  const subscribers = await listSubscribers()
  return subscribers.find((subscriber) => subscriber.id === subscriberId && !subscriber.archivedAt) ?? null
}

const TOO_SLOW = new Set(["himbeer auf reis", "quark mit johannisbeeren"])

function isSet(product: { sku: string; name: string; type: string }) {
  return product.type === "Sets" || /set/i.test(product.name) || /s$/i.test(product.sku.trim())
}

function tooSlowToCollect(name: string) {
  return TOO_SLOW.has(name.trim().toLocaleLowerCase("de-DE"))
}

function articleNumber(sku: string) {
  const match = sku.match(/(\d+)/)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}
