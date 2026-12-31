import { createHash, randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { kockartzHotelIds, listB2bPortals } from "@/lib/b2b-portals"
import { readClosureStore, deliveryDayClosed, subscriberClosedOn } from "@/lib/bakery-closures"
import { dayIsPaused } from "@/lib/subscription-pause"
import { todayInBerlin } from "@/lib/delivery-date"
import { currentEveningLines, deliveryDayLines, eveningOrderKey, listEveningOrderRecords } from "@/lib/evening-orders"
import { NACHBESTELLUNG_GEBUEHR, nachbestellungGebuehr } from "@/lib/nachbestellung-fee"
import { orderChangeIsLate } from "@/lib/order-changes"
import {
  addDays,
  addWorkingDays,
  closedBillingPeriods,
  firstInvoiceSerial,
  formatGrossInput,
  formatPeriod,
  invoiceCoversPeriod,
  invoiceDraftPeriod,
  invoiceNumber,
  nextInvoiceSerial,
  parseManualInvoiceNumber,
  invoiceLineFromDraft,
  lineFromGross,
  parseGross,
  roundMoney,
  type Invoice,
  type InvoiceDraft,
  type InvoiceLine,
} from "@/lib/invoice-math"
import { bakeryHint } from "@/lib/product-photos"
import { deliveryUnits } from "@/lib/delivery-bakeries"
import { readBakeryPrices, sheetQuote } from "@/lib/bakery-prices"
import { bakeryForArticle, describeProduct, normalizeArticle } from "@/lib/product-article"
import { formatPrice, type CatalogProduct } from "@/lib/product-types"
import { deliverInvoice } from "@/lib/invoice-mail"
import { sendOneSavedInvoice } from "@/lib/invoice-send-one"
import { applyInvoiceSentMark, invoiceReadyToSend } from "@/lib/invoice-sent-mark"
import { listProducts } from "@/lib/products"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import {
  billingForCards,
  invoiceAccountName,
  invoiceAddressText,
  invoiceRecipientName,
  readClientBillingStore,
} from "@/lib/client-billing"
import { listSubscribers } from "@/lib/subscribers"
import type { Subscriber, SubscriberProduct } from "@/lib/subscriber-types"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const LEDGER_FILE = localDataPath("invoices.json")
const LEDGER_NAME = "invoices.json"
const BILLING_START = "2026-12-01"

type Ledger = {
  sequence: Record<number, number>
  invoices: Invoice[]
}

export type InvoiceWait = {
  customerName: string
  periodLabel: string
  reason: string
  segment: "b2c" | "b2b"
}

const NAME_ALIASES: Record<string, string> = {
  "bio broetchen": "biobroetchen",
  bergsteiger: "bergsteiger broetchen",
  "broetchenset 10er": "broetchen set 10er",
  "broetchenset 6er": "broetchen set 6er",
  "suesse broetchen": "suesses broetchen",
  "halbes oberlaender geschnitten": "oberlander 500g",
  "oberlander 500g geschnitten": "oberlander 500g",
  "schoko streusel brotchen": "schoko streuselbrotchen",
}

const VENDOR_RANK: Record<string, number> = {
  Heidbüchel: 0,
  Moss: 1,
  Kockartz: 2,
}

const GIVEN_ARTICLE_PRICES: Record<string, number> = {
  "0308": 7.2,
  "0334": 8.2,
  "0352": 7.6,
  "0301": 7.2,
}

const STATED_PRODUCT_PRICES: Record<string, number> = {
  "siebenkorn 750g": 4.35,
  "obstschnitte gemischt": 2.8,
  nussschlingen: 2.1,
  "oberlaender 1000g": 4.5,
  "oberlaender 500g": 3.15,
  "weisse eier": 0.45,
  "braune eier": 0.45,
  "bio eier": 0.45,
}

const CUSTOMER_PRODUCT_PRICES: Record<string, Record<string, number>> = {
  "gabriele johnen": { broetchen: 0.5 },
  esser: { aprikosenfladen: 7.2 },
  missionshaus: { "weck mit rosinen 500g": 5 },
}

const SLICED_BASES = ["siebenkorn 750g", "oberlaender 1000g", "oberlaender 500g"]

type Quote = {
  vendor: string
  price: number
}

export function invoiceClients(subscribers: Subscriber[]) {
  const clients: Array<{ key: string; number: number; name: string; segment: "b2c" | "b2b" }> = []
  const seen = new Map<string, (typeof clients)[number]>()
  for (const subscriber of subscribers) {
    if (subscriber.archivedAt) continue
    const key = clientKey(subscriber.name)
    const existing = seen.get(key)
    if (existing) {
      if (subscriber.segment === "b2b") existing.segment = "b2b"
      continue
    }
    const client = {
      key,
      number: clients.length + 1,
      name: subscriber.name.trim(),
      segment: subscriber.segment === "b2b" ? ("b2b" as const) : ("b2c" as const),
    }
    clients.push(client)
    seen.set(key, client)
  }
  return clients
}

const MONTH_NAMES = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
]

export function mailingWindow(year: number, month: number, day: number) {
  if (day === 1) {
    return month === 1
      ? { year: year - 1, month: 12, scheduled: true }
      : { year, month: month - 1, scheduled: true }
  }
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { year, month, scheduled: day === last }
}

export function monthName(month: number) {
  return MONTH_NAMES[month - 1] ?? String(month)
}

export function mailingItems(invoices: Invoice[], subscribers: Subscriber[], year: number, month: number) {
  const emails = new Map<string, string>()
  for (const subscriber of subscribers) {
    const key = clientKey(subscriber.name)
    if (!subscriber.email || emails.has(key)) continue
    emails.set(key, subscriber.email)
  }
  return invoices.flatMap((invoice) => {
    const [invoiceYear, invoiceMonth] = invoice.issuedOn.split("-").map(Number)
    if (invoice.source === "amazon") return []
    if (invoiceYear !== year || invoiceMonth !== month) return []
    return [
      {
        id: invoice.id,
        number: invoice.number,
        customerName: invoice.customerName,
        email: emails.get(clientKey(invoiceAccountName(invoice))) ?? "",
        sentAt: invoice.sentAt ?? null,
      },
    ]
  })
}

export async function sendMonthInvoices(year: number, month: number) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return { ok: false as const, error: "Неизвестный месяц." }
  }
  const [ledger, subscribers] = await Promise.all([loadLedger(), listSubscribers()])
  const invoices = ledger.invoices
  const items = mailingItems(invoices, subscribers, year, month)
  const pending = items.filter((item) => invoiceReadyToSend(item))
  if (pending.length === 0) {
    return {
      ok: false as const,
      error: items.length === 0
        ? "За этот месяц ещё нет сохранённых счетов."
        : "Нет новых счетов с почтой. Без адреса письмо не уходит.",
    }
  }

  let sent = 0
  for (const item of pending) {
    const invoice = invoices.find((entry) => entry.id === item.id)
    if (!invoice) continue
    const result = await deliverInvoice(item.email, invoice)
    if (!result.ok) {
      if (sent === 0) return result
      break
    }
    sent += 1
  }
  return {
    ok: true as const,
    sent,
    skipped: items.filter((item) => !item.email).length,
  }
}

export async function sendOneInvoice(id: string) {
  const [ledger, subscribers] = await Promise.all([loadLedger(), listSubscribers()])
  return sendOneSavedInvoice({
    id,
    invoices: ledger.invoices,
    subscribers,
    deliver: deliverInvoice,
    markSent: async (invoiceId, email) => {
      const current = await loadLedger()
      const invoice = current.invoices.find((entry) => entry.id === invoiceId)
      if (!invoice) return
      const mark = applyInvoiceSentMark(invoice, true, new Date().toISOString(), email)
      invoice.sentAt = mark.sentAt
      invoice.sentTo = mark.sentTo
      await persistLedger(current)
    },
  })
}

export async function listInvoices() {
  const ledger = await loadLedger()
  return ledger.invoices.sort((left, right) => invoiceOrder(right.number) - invoiceOrder(left.number))
}

export function sameInvoiceClient(left: string, right: string) {
  return clientKey(left) === clientKey(right)
}

export async function ensureDueInvoices() {
  const today = todayInBerlin()
  const ledger = await loadLedger()
  let subscribers: Subscriber[]
  let catalog: CatalogProduct[]
  try {
    ;[subscribers, catalog] = await Promise.all([listSubscribers(), listProducts()])
  } catch {
    return { created: 0, waiting: [] as InvoiceWait[] }
  }
  const [portals, eveningRecords] = await Promise.all([listB2bPortals(), listEveningOrderRecords()])
  const eveningOrders = new Map([...eveningRecords].map(([key, record]) => [key, currentEveningLines(record)]))
  const context = {
    subscribers,
    catalog,
    portals,
    eveningOrders,
    eveningRecords,
    index: priceIndex(catalog),
    remembered: rememberedUnitPrices(ledger.invoices),
  }
  const groups = new Map<string, Subscriber[]>()
  for (const subscriber of subscribers) {
    if (subscriber.archivedAt) continue
    const key = clientKey(subscriber.name)
    const group = groups.get(key) ?? []
    group.push(subscriber)
    groups.set(key, group)
  }

  const waiting: InvoiceWait[] = []
  for (const [key, cards] of groups) {
    const segment = cards.some((card) => card.segment === "b2b") ? "b2b" : "b2c"
    for (const period of closedBillingPeriods(segment, today, BILLING_START)) {
      if (period.to.slice(0, 7) >= today.slice(0, 7)) continue
      const exists = ledger.invoices.some(
        (invoice) =>
          sameInvoiceClient(invoiceAccountName(invoice), cards[0]?.name ?? "") &&
          invoiceCoversPeriod(invoice, period),
      )
      if (exists) continue
      const draft = await composeInvoiceDraft(context, key, period.from, period.to)
      if (!draft.ok) continue
      const missing = draft.draft.lines.filter((line) => !line.gross)
      if (missing.length === 0) continue
      waiting.push({
        customerName: draft.draft.customerName,
        periodLabel: draft.draft.periodLabel,
        reason: missing.map((line) => `${line.name}: ${line.note || "нет цены"}`).join("; "),
        segment,
      })
    }
  }
  return { created: 0, waiting }
}

export async function buildInvoiceDraft(input: {
  clientKey: string
  from: string
  to: string
}): Promise<{ ok: true; draft: InvoiceDraft } | { ok: false; error: string }> {
  if (!isIsoDate(input.from) || !isIsoDate(input.to) || input.from > input.to) {
    return { ok: false, error: "Укажите период: дата «с» не позже даты «по»." }
  }

  let subscribers: Subscriber[]
  let catalog: CatalogProduct[]
  try {
    ;[subscribers, catalog] = await Promise.all([listSubscribers(), listProducts()])
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось прочитать данные"
    return { ok: false, error: message }
  }
  const [portals, eveningRecords, ledger] = await Promise.all([
    listB2bPortals(),
    listEveningOrderRecords(),
    loadLedger(),
  ])
  const eveningOrders = new Map([...eveningRecords].map(([key, record]) => [key, currentEveningLines(record)]))
  return await composeInvoiceDraft(
    {
      subscribers,
      portals,
      eveningOrders,
      eveningRecords,
      index: priceIndex(catalog),
      remembered: rememberedUnitPrices(ledger.invoices),
    },
    input.clientKey,
    input.from,
    input.to,
  )
}

async function composeInvoiceDraft(
  context: {
    subscribers: Subscriber[]
    portals: Awaited<ReturnType<typeof listB2bPortals>>
    eveningOrders: Map<string, ReturnType<typeof currentEveningLines>>
    eveningRecords: Awaited<ReturnType<typeof listEveningOrderRecords>>
    index: ReturnType<typeof priceIndex>
    remembered: Map<string, Map<string, number>>
  },
  clientKeyValue: string,
  from: string,
  to: string,
): Promise<{ ok: true; draft: InvoiceDraft } | { ok: false; error: string }> {
  const { subscribers, portals, eveningOrders, eveningRecords, index, remembered } = context
  const priceLists = await readBakeryPrices()
  const knownPrices = remembered.get(clientKeyValue) ?? new Map<string, number>()
  const closures = await readClosureStore()
  const named = subscribers.filter((subscriber) => clientKey(subscriber.name) === clientKeyValue)
  if (named.length === 0) return { ok: false, error: "Клиент не найден." }
  const cards = named.filter((subscriber) => !subscriber.archivedAt)
  if (cards.length === 0) {
    return { ok: false, error: "Клиент в архиве. Верните карточку, чтобы выставить счёт." }
  }

  const portalBakery = new Map(portals.map((portal) => [portal.subscriberId, portal.bakery]))
  const portalIds = new Set(portals.map((portal) => portal.subscriberId))
  const hotelIds = kockartzHotelIds(portals)
  const deliveryDays = new Set<string>()
  const gebuehrDays = new Set<string>()
  let deliveryUnitsTotal = 0
  function addDeliveryDay(
    date: string,
    lines: Array<{ name: string; quantity: number; article?: string }>,
    card?: Subscriber,
  ) {
    deliveryDays.add(date)
    deliveryUnitsTotal += deliveryUnits(lines)
    if (!card) return
    const saved = eveningOrders.get(eveningOrderKey(card.id, date)) ?? []
    if (saved.length === 0) return
    const versions = eveningRecords.get(eveningOrderKey(card.id, date))?.versions ?? []
    const fee = nachbestellungGebuehr({
      hasLines: true,
      late: versions.some((version) => Boolean(version.at && orderChangeIsLate(date, version.at))),
      extraDay: !card.deliveryDates.includes(date),
      portalOrder: portalIds.has(card.id),
    })
    if (fee > 0) gebuehrDays.add(`${card.id}:${date}`)
  }
  const buckets = new Map<
    string,
    { key: string; name: string; quantity: number; quotes: Quote[]; missing: boolean; sheetMiss: string }
  >()
  const active: Subscriber[] = []
  const portalName = new Map<string, string>()
  for (const portal of portals) {
    const owner = subscribers.find((item) => item.id === portal.subscriberId)
    if (owner) portalName.set(owner.name.trim().toLocaleLowerCase("ru"), portal.bakery)
  }
  function splitMossDelivery(card: Subscriber) {
    const name = card.name.trim().toLocaleLowerCase("ru")
    if (portalName.get(name) !== "Moss") return false
    const addresses = new Set(
      subscribers
        .filter((item) => !item.archivedAt && item.name.trim().toLocaleLowerCase("ru") === name)
        .map((item) => item.address.trim().toLocaleLowerCase("ru")),
    )
    return addresses.size > 1
  }

  function addProduct(product: SubscriberProduct, times: number, hint: string) {
    if (product.quantity <= 0 || times <= 0) return
    const described = describeProduct(product)
    const name = described.name || product.name.trim()
    const article = normalizeArticle(described.article || product.article || "")
    const key = article ? `product:${article}:${normalizeName(name)}` : `product:${normalizeName(name)}`
    const vendor = described.bakery || hint
    const listed = quotesFor(index, product, vendor)
    const given = GIVEN_ARTICLE_PRICES[article]
    const stated =
      CUSTOMER_PRODUCT_PRICES[clientKeyValue]?.[normalizeName(product.name)] ?? statedProductPrice(product.name)
    const sheet = sheetQuote(priceLists, vendor, name)
    const quotes =
      sheet.kind === "price"
        ? [{ vendor: sheet.bakery, price: sheet.price }]
        : sheet.kind === "miss"
          ? []
          : stated != null
            ? [{ vendor: "", price: stated }]
            : listed.length > 0 || given == null
              ? listed
              : [{ vendor: "", price: given }]
    const bucket = buckets.get(key) ?? { key, name, quantity: 0, quotes: [], missing: false, sheetMiss: "" }
    bucket.quantity += product.quantity * times
    if (sheet.kind === "price") {
      bucket.sheetMiss = ""
      bucket.quotes.push(...quotes)
    } else if (sheet.kind === "miss") {
      if (bucket.quotes.length === 0) bucket.sheetMiss = sheet.bakery
    } else if (quotes.length === 0) {
      bucket.missing = true
    } else {
      bucket.quotes.push(...quotes)
    }
    buckets.set(key, bucket)
  }

  for (const card of cards) {
    const hint = bakeryHint(card.comment)
    if (hotelIds.has(card.id)) {
      let ordered = false
      for (let date = from; date <= to; date = addDays(date, 1)) {
        const lines = eveningOrders.get(eveningOrderKey(card.id, date)) ?? []
        if (lines.length === 0 || lieferscheinClosed(lines, date, closures) || dayIsPaused(card.pauses, date)) continue
        ordered = true
        addDeliveryDay(date, lines, card)
        for (const line of lines) addProduct(line, 1, "Kockartz")
      }
      if (ordered) active.push(card)
      continue
    }

    if (splitMossDelivery(card)) {
      const dates = card.deliveryDates.filter(
        (date) => date >= from && date <= to && !subscriberClosedOn(card, date, closures) && !dayIsPaused(card.pauses, date),
      )
      const standing = new Set(dates)
      let ordered = false
      for (const date of dates) {
        const saved = eveningOrders.get(eveningOrderKey(card.id, date))
        if (saved && saved.length > 0 && lieferscheinClosed(saved, date, closures)) continue
        const lines = deliveryDayLines(saved, card.products)
        if (lines.length === 0) continue
        ordered = true
        addDeliveryDay(date, lines, card)
        for (const line of lines) addProduct(line, 1, hint || "Moss")
      }
      for (let date = from; date <= to; date = addDays(date, 1)) {
        if (standing.has(date) || dayIsPaused(card.pauses, date)) continue
        const lines = eveningOrders.get(eveningOrderKey(card.id, date)) ?? []
        if (lines.length === 0 || lieferscheinClosed(lines, date, closures)) continue
        ordered = true
        addDeliveryDay(date, lines, card)
        for (const line of lines) addProduct(line, 1, "Moss")
      }
      if (ordered) active.push(card)
      continue
    }

    const dates = card.deliveryDates.filter(
      (date) => date >= from && date <= to && !subscriberClosedOn(card, date, closures) && !dayIsPaused(card.pauses, date),
    )
    const standingDates: string[] = []
    if (dates.length > 0) active.push(card)
    for (const date of dates) {
      const saved = eveningOrders.get(eveningOrderKey(card.id, date))
      if (saved && saved.length > 0 && lieferscheinClosed(saved, date, closures)) continue
      const lines = deliveryDayLines(saved, card.products)
      if (lines.length === 0) continue
      addDeliveryDay(date, lines, card)
      if (saved && saved.length > 0) {
        for (const line of lines) addProduct(line, 1, hint)
      } else {
        standingDates.push(date)
      }
    }
    for (const product of card.products) addProduct(product, standingDates.length, hint)
    if (portalBakery.get(card.id) !== "Moss") continue
    const standing = new Set(dates)
    let extra = false
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (standing.has(date) || dayIsPaused(card.pauses, date)) continue
      const lines = eveningOrders.get(eveningOrderKey(card.id, date)) ?? []
      if (lines.length === 0 || lieferscheinClosed(lines, date, closures)) continue
      extra = true
      addDeliveryDay(date, lines, card)
      for (const line of lines) addProduct(line, 1, "Moss")
    }
    if (extra && !active.includes(card)) active.push(card)
  }

  if (deliveryDays.size === 0) {
    return { ok: false, error: "В этом периоде нет доставок. Закрытые дни пекарни не считаются." }
  }

  const days = [...deliveryDays].sort()
  const segment = cards.some((card) => card.segment === "b2b") ? "b2b" : "b2c"
  const issuedOn = todayInBerlin()
  const dueOn = segment === "b2c" ? addWorkingDays(issuedOn, 7) : addDays(issuedOn, 7)
  const { periodFrom, periodTo } = invoiceDraftPeriod(segment, from, to, days)
  const deliveryPrices = [
    ...new Set(active.map((card) => card.deliveryPrice).filter((price) => price != null)),
  ]
  const lines: InvoiceDraft["lines"] = [...buckets.values()].map((bucket) => {
    const prices = uniqueQuotes(bucket.quotes)
    const ready = !bucket.missing && prices.length === 1
    const known = prices.length === 0 ? knownPrices.get(normalizeName(bucket.name)) : undefined
    return {
      key: bucket.key,
      name: bucket.name,
      quantity: bucket.quantity,
      gross: bucket.sheetMiss
        ? ""
        : ready && prices[0]
          ? formatGrossInput(prices[0].price)
          : known == null
            ? ""
            : formatGrossInput(known),
      note: bucket.sheetMiss
        ? `Нет в прайсе ${bucket.sheetMiss}.`
        : ready || known != null
          ? ""
          : priceNote(bucket.missing, prices),
    }
  })

  const discounts = [
    ...new Set(active.map((card) => card.discountPercent).filter((percent) => percent != null)),
  ]
  const discountPercent = discounts.length === 1 && discounts[0] != null ? discounts[0] : 0
  lines.push({
    key: "versand",
    name: "Versand",
    quantity: deliveryUnitsTotal > 0 ? deliveryUnitsTotal : days.length,
    gross: deliveryPrices.length === 1 && deliveryPrices[0] != null ? formatGrossInput(deliveryPrices[0]) : "",
    note:
      deliveryPrices.length === 1
        ? ""
        : deliveryPrices.length === 0
          ? "Цена доставки не указана — впишите обещанную."
          : "На карточках разные цены доставки — укажите одну.",
  })
  if (gebuehrDays.size > 0) {
    lines.push({
      key: "gebuehr",
      name: "Gebühr",
      quantity: gebuehrDays.size,
      gross: formatGrossInput(NACHBESTELLUNG_GEBUEHR),
      note: "",
    })
  }

  const billing = billingForCards(await readClientBillingStore(), [...active, ...cards])
  const accountName = active[0]?.name.trim() || cards[0]?.name.trim() || ""
  const addresses = [
    ...new Set(
      [...active, ...cards].map((card) => invoiceAddressText(card.address, billing)).filter(Boolean),
    ),
  ]
  const warnings = [
    addresses.length > 1 ? "У клиента несколько адресов. В счёте указан первый." : "",
    addresses.length === 0 ? "В абонементе нет адреса." : "",
    discounts.length > 1 ? "На карточках разная скидка. Укажите одну в поле скидки." : "",
  ].filter(Boolean)

  return {
    ok: true,
    draft: {
      clientKey: clientKeyValue,
      from,
      to,
      customerName: invoiceRecipientName(accountName, billing),
      customerLines: addressLines(addresses[0] ?? ""),
      accountName,
      subscriberId: active[0]?.id || cards[0]?.id || "",
      issuedOn,
      dueOn,
      periodFrom,
      periodTo,
      periodLabel: formatPeriod(periodFrom, periodTo),
      deliveryDays: days,
      lines,
      warnings,
      discountPercent,
      segment,
    },
  }
}

export async function saveInvoice(input: {
  clientKey: string
  from: string
  to: string
  prices: Record<string, string>
  discountPercent: number
  customerName: string
  extras: Array<{ name: string; quantity: number; gross: string }>
  number: string
}): Promise<{ ok: true; invoice: Invoice } | { ok: false; error: string }> {
  const built = await buildInvoiceDraft(input)
  if (!built.ok) return built
  if (!Number.isFinite(input.discountPercent) || input.discountPercent < 0 || input.discountPercent > 100) {
    return { ok: false, error: "Укажите скидку от 0 до 100." }
  }
  const customerName = input.customerName.trim()
  if (!customerName) return { ok: false, error: "Укажите имя." }
  if (!input.number.trim()) return { ok: false, error: "Укажите номер счёта." }

  const lines: InvoiceLine[] = []
  const versand = built.draft.lines.filter((line) => line.key === "versand")
  const products = built.draft.lines.filter((line) => line.key !== "versand")
  for (const line of products) {
    const gross = parseGross(input.prices[line.key] ?? "")
    if (gross == null) return { ok: false, error: `Укажите цену: ${line.name}.` }
    lines.push(invoiceLineFromDraft(line, gross, input.discountPercent))
  }
  for (const extra of input.extras) {
    const name = extra.name.trim()
    if (!name) return { ok: false, error: "Укажите название дополнительной позиции." }
    if (!Number.isInteger(extra.quantity) || extra.quantity < 1 || extra.quantity > 9999) {
      return { ok: false, error: `Укажите количество: ${name}.` }
    }
    const gross = parseGross(extra.gross)
    if (gross == null) return { ok: false, error: `Укажите цену: ${name}.` }
    lines.push(invoiceLineFromDraft({ key: "extra", name, quantity: extra.quantity }, gross, input.discountPercent))
  }
  for (const line of versand) {
    const gross = parseGross(input.prices[line.key] ?? "")
    if (gross == null) return { ok: false, error: `Укажите цену: ${line.name}.` }
    lines.push(invoiceLineFromDraft(line, gross, input.discountPercent))
  }

  const ledger = await loadLedger()
  const year = Number(built.draft.issuedOn.slice(0, 4))
  const assigned = takeInvoiceNumber(ledger, year, input.number)
  if (!assigned.ok) return assigned
  const invoice: Invoice = {
    id: randomUUID(),
    number: assigned.number,
    issuedOn: built.draft.issuedOn,
    dueOn: built.draft.dueOn,
    periodFrom: built.draft.periodFrom,
    periodTo: built.draft.periodTo,
    periodLabel: built.draft.periodLabel,
    customerName,
    customerLines: built.draft.customerLines,
    accountName: built.draft.accountName || built.draft.customerName,
    subscriberId: built.draft.subscriberId,
    lines,
    comment: "",
    source: "subscription",
    taxMode: "included",
    segment: built.draft.segment,
  }
  ledger.invoices.push(invoice)
  await persistLedger(ledger)
  return { ok: true, invoice }
}

export async function saveUploadedAmazonInvoice(input: {
  from: string
  to: string
  segment: "b2c" | "b2b"
  lines: Array<{ name: string; quantity: number; amount: number }>
  customerName?: string
  customerLines?: string[]
  issuedOn?: string
  orderNumber?: string
  number?: string
}): Promise<{ ok: true; invoice: Invoice; already: boolean } | { ok: false; error: string }> {
  if (input.segment !== "b2c" && input.segment !== "b2b") return { ok: false, error: "Выберите B2C или B2B." }
  const from = isIsoDate(input.from) ? input.from : ""
  const to = isIsoDate(input.to) ? input.to : ""
  if (!from || !to || from > to) return { ok: false, error: "Укажите период счёта." }
  const orderNumber = (input.orderNumber ?? "").trim()
  if (orderNumber && !/^\d{3}-\d{7}-\d{7}$/.test(orderNumber)) {
    return { ok: false, error: "Не вижу номер заказа Amazon." }
  }
  const customerName = (input.customerName ?? "Amazon").replace(/\s+/g, " ").trim().slice(0, 160)
  if (!customerName) return { ok: false, error: "Укажите имя покупателя." }
  const customerLines = (input.customerLines ?? ["amazon.de"])
    .map((line) => line.replace(/\s+/g, " ").trim().slice(0, 160))
    .filter(Boolean)
    .slice(0, 6)
  if (input.lines.length === 0 || input.lines.length > 200) {
    return { ok: false, error: "В отчёте нет товаров для счёта." }
  }
  const lines: InvoiceLine[] = []
  for (const line of input.lines) {
    const name = line.name.replace(/\s+/g, " ").trim()
    if (!name || name.length > 240) return { ok: false, error: "В строке нет названия товара." }
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99999) {
      return { ok: false, error: `Укажите количество: ${name}.` }
    }
    if (!Number.isFinite(line.amount) || line.amount <= 0) return { ok: false, error: `Укажите сумму: ${name}.` }
    const amount = roundMoney(line.amount)
    lines.push({
      name,
      quantity: line.quantity,
      unitNet: roundMoney(amount / line.quantity),
      tax: null,
      amount,
      discountPercent: null,
    })
  }
  const id = orderNumber
    ? `amazon:order:${orderNumber}`
    : `amazon:report:${createHash("sha256")
        .update(lines.map((line) => `${line.name}|${line.quantity}|${line.amount}`).join("\n"))
        .digest("hex")
        .slice(0, 20)}`
  const ledger = await loadLedger()
  const existing = ledger.invoices.find((invoice) => invoice.id === id)
  if (existing) return { ok: true, invoice: existing, already: true }
  const documentDate = isIsoDate(input.issuedOn ?? "") ? (input.issuedOn as string) : ""
  const issuedOn = documentDate || to
  const periodFrom = documentDate || from
  const periodTo = documentDate || to
  const year = Number(issuedOn.slice(0, 4))
  const assigned = takeInvoiceNumber(ledger, year, input.number)
  if (!assigned.ok) return assigned
  const invoice: Invoice = {
    id,
    number: assigned.number,
    issuedOn,
    dueOn: addDays(issuedOn, 7),
    periodFrom,
    periodTo,
    periodLabel: formatPeriod(periodFrom, periodTo),
    customerName,
    customerLines: customerLines.length > 0 ? customerLines : ["amazon.de"],
    lines,
    comment: orderNumber ? `Amazon Bestellung ${orderNumber}` : "Amazon, Verkäufe nach Erstattungen",
    source: "amazon",
    taxMode: "included",
    segment: input.segment,
  }
  ledger.invoices.push(invoice)
  await persistLedger(ledger)
  return { ok: true, invoice, already: false }
}

export async function updateInvoice(input: {
  id: string
  customerName: string
  lines: Array<{ name: string; quantity: number; gross: string; discountPercent: number }>
}): Promise<{ ok: true; invoice: Invoice } | { ok: false; error: string }> {
  const customerName = input.customerName.trim()
  if (!customerName) return { ok: false, error: "Укажите имя." }
  if (input.lines.length === 0) return { ok: false, error: "В счёте нужна хотя бы одна позиция." }
  const ledger = await loadLedger()
  const invoice = ledger.invoices.find((item) => item.id === input.id)
  if (!invoice || invoice.source !== "subscription") return { ok: false, error: "Счёт не найден." }

  const lines: InvoiceLine[] = []
  for (const line of input.lines) {
    const name = line.name.trim()
    if (!name) return { ok: false, error: "Укажите название позиции." }
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 9999) {
      return { ok: false, error: `Укажите количество: ${name}.` }
    }
    const gross = parseGross(line.gross)
    if (gross == null) return { ok: false, error: `Укажите цену: ${name}.` }
    const discount = normalizeName(name) === "versand" ? 0 : line.discountPercent
    lines.push(lineFromGross(name, line.quantity, gross, discount))
  }
  invoice.customerName = customerName
  invoice.lines = lines
  await persistLedger(ledger)
  return { ok: true, invoice }
}

export async function setInvoiceSentMark(id: string, sent: boolean) {
  const ledger = await loadLedger()
  const invoice = ledger.invoices.find((entry) => entry.id === id)
  if (!invoice) return { ok: false as const, error: "Счёт не найден." }
  const mark = applyInvoiceSentMark(invoice, sent, new Date().toISOString(), invoice.sentTo ?? "")
  invoice.sentAt = mark.sentAt
  invoice.sentTo = mark.sentTo
  await persistLedger(ledger)
  return { ok: true as const, sentAt: invoice.sentAt }
}

export async function removeInvoice(id: string) {
  if (!id) return { ok: false as const, error: "Счёт не найден." }
  const ledger = await loadLedger()
  const invoice = ledger.invoices.find((item) => item.id === id)
  if (!invoice) return { ok: false as const, error: "Счёт не найден." }
  ledger.invoices = ledger.invoices.filter((item) => item.id !== id)
  await persistLedger(ledger)
  return { ok: true as const }
}

function lieferscheinClosed(
  lines: Array<{ article?: string }>,
  date: string,
  closures: Awaited<ReturnType<typeof readClosureStore>>,
) {
  return deliveryDayClosed(lines, date, closures)
}

function statedProductPrice(name: string) {
  const normalized = normalizeName(name)
  const sliced = /\bgeschnitten\b|\bgeschn\b|\bschnitt\b/.test(normalized)
  const base = normalized.replace(/\bgeschnitten\b|\bgeschn\b|\bschnitt\b/g, " ").replace(/\s+/g, " ").trim()
  const price = STATED_PRODUCT_PRICES[base]
  if (price == null) return undefined
  if (sliced && SLICED_BASES.includes(base)) return roundMoney(price + 0.5)
  return price
}

function clientKey(name: string) {
  return name.trim().toLocaleLowerCase("ru")
}

function rememberedUnitPrices(invoices: Invoice[]) {
  const byClient = new Map<string, Map<string, number>>()
  const ordered = [...invoices].sort(
    (left, right) => left.issuedOn.localeCompare(right.issuedOn) || invoiceOrder(left.number) - invoiceOrder(right.number),
  )
  for (const invoice of ordered) {
    const prices = byClient.get(clientKey(invoiceAccountName(invoice))) ?? new Map<string, number>()
    for (const line of invoice.lines) {
      if (normalizeName(line.name) === "versand" || line.unitNet == null) continue
      prices.set(normalizeName(line.name), line.unitNet)
    }
    byClient.set(clientKey(invoiceAccountName(invoice)), prices)
  }
  return byClient
}

function priceIndex(catalog: CatalogProduct[]) {
  const bySku = new Map<string, CatalogProduct[]>()
  const byName = new Map<string, CatalogProduct[]>()
  for (const product of catalog) {
    const sku = product.sku.trim().toUpperCase()
    if (sku) {
      const group = bySku.get(sku) ?? []
      group.push(product)
      bySku.set(sku, group)
    }
    const name = normalizeName(product.name)
    if (!name) continue
    const named = byName.get(name) ?? []
    named.push(product)
    byName.set(name, named)
  }
  return { bySku, byName }
}

function quotesFor(
  index: ReturnType<typeof priceIndex>,
  product: SubscriberProduct,
  vendor: string,
): Quote[] {
  const described = describeProduct(product)
  let matches: CatalogProduct[] = []
  if (described.article) {
    matches = index.bySku.get(normalizeArticle(described.article).toUpperCase()) ?? []
  }
  if (matches.length === 0) {
    const normalized = normalizeName(described.name || product.name)
    const key = NAME_ALIASES[normalized] ?? normalized
    matches = index.byName.get(key) ?? []
  }
  const bakery = described.bakery || vendor || bakeryForArticle(described.article)
  if (bakery) {
    const same = matches.filter((item) => item.vendor === bakery)
    if (same.length > 0) matches = same
  }
  const active = matches.filter((item) => item.status === "active")
  const list = active.length > 0 ? active : matches
  return uniqueQuotes(
    list.flatMap((item) =>
      item.price == null ? [] : [{ vendor: item.vendor, price: item.price }],
    ),
  )
}

function uniqueQuotes(quotes: Quote[]) {
  const seen = new Set<string>()
  const unique: Quote[] = []
  for (const quote of [...quotes].sort(
    (left, right) => (VENDOR_RANK[left.vendor] ?? 9) - (VENDOR_RANK[right.vendor] ?? 9),
  )) {
    const key = `${quote.vendor}:${quote.price}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(quote)
  }
  return unique
}

function priceNote(missing: boolean, quotes: Quote[]) {
  if (quotes.length === 0) return "Нет в каталоге — укажите цену."
  const listed = quotes.map((quote) => `${quote.vendor} ${formatPrice(quote.price)}`).join(", ")
  if (missing) return `Не у всех одинаковая цена. В каталоге: ${listed}.`
  return `В каталоге несколько цен: ${listed}.`
}

function normalizeName(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("de-DE")
    .replaceAll("ß", "ss")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split("-").map(Number)
  if (!year || !month || !day) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function takeInvoiceNumber(
  ledger: Ledger,
  year: number,
  manual?: string,
): { ok: true; number: string } | { ok: false; error: string } {
  if (manual != null && manual.trim() !== "") {
    const parsed = parseManualInvoiceNumber(manual, year)
    if (!parsed.ok) return parsed
    if (ledger.invoices.some((invoice) => invoice.number === parsed.number)) {
      return { ok: false, error: `Номер ${parsed.number} уже есть.` }
    }
    ledger.sequence[year] = Math.max(ledger.sequence[year] ?? 0, parsed.serial + 1)
    return { ok: true, number: parsed.number }
  }
  const serial = nextInvoiceSerial(year, ledger.sequence, ledger.invoices.map((invoice) => invoice.number))
  ledger.sequence[year] = serial + 1
  return { ok: true, number: invoiceNumber(year, serial) }
}

function invoiceOrder(number: string) {
  const match = /^R(\d+)-(\d+)$/.exec(number)
  if (!match?.[1] || !match[2]) return 0
  return Number(match[1]) * 100000 + Number(match[2])
}

export async function upcomingInvoiceNumber() {
  const ledger = await loadLedger()
  const year = Number(todayInBerlin().slice(0, 4))
  return invoiceNumber(year, nextInvoiceSerial(year, ledger.sequence, ledger.invoices.map((invoice) => invoice.number)))
}

async function loadLedger(): Promise<Ledger> {
  const [localText, remoteText] = await Promise.all([readLocalLedger(), readStoredText(LEDGER_NAME)])
  const local = parseLedger(localText)
  const remote = parseLedger(remoteText)
  const invoices = new Map<string, Invoice>()
  for (const invoice of [...remote.invoices, ...local.invoices]) {
    const key =
      invoice.source === "amazon"
        ? `amazon|${invoice.id}`
        : `${clientKey(invoiceAccountName(invoice))}|${invoice.periodFrom}|${invoice.periodTo}`
    const current = invoices.get(key)
    if (!current) invoices.set(key, invoice)
    else if (invoice.sentAt && !current.sentAt) invoices.set(key, invoice)
    else if (!current.sentAt && invoiceOrder(invoice.number) < invoiceOrder(current.number)) {
      invoices.set(key, invoice)
    }
  }
  const list = [...invoices.values()]
  const sequence: Record<number, number> = {}
  for (const source of [remote.sequence, local.sequence]) {
    for (const [year, serial] of Object.entries(source)) {
      const yearNumber = Number(year)
      sequence[yearNumber] = Math.max(sequence[yearNumber] ?? 0, serial)
    }
  }
  for (const invoice of list) {
    const match = /^R(\d+)-(\d+)$/.exec(invoice.number)
    if (!match?.[1] || !match[2]) continue
    const year = 2000 + Number(match[1])
    sequence[year] = Math.max(sequence[year] ?? firstInvoiceSerial(year), Number(match[2]) + 1)
  }
  return { sequence, invoices: list }
}

async function persistLedger(ledger: Ledger) {
  const body = `${JSON.stringify(ledger, null, 2)}\n`
  try {
    await mkdir(path.dirname(LEDGER_FILE), { recursive: true })
    await writeFile(LEDGER_FILE, body, "utf8")
  } catch {
    // The phone reads the uploaded copy. A locked disk does not block that.
  }
  await writeDataText(LEDGER_NAME, body)
}

async function readLocalLedger() {
  try {
    return await readFile(LEDGER_FILE, "utf8")
  } catch {
    return null
  }
}

function parseLedger(text: string | null): Ledger {
  if (!text) return { sequence: {}, invoices: [] }
  try {
    const parsed = JSON.parse(text) as { sequence?: unknown; invoices?: unknown }
    const sequence: Record<number, number> = {}
    if (parsed.sequence && typeof parsed.sequence === "object" && !Array.isArray(parsed.sequence)) {
      for (const [year, serial] of Object.entries(parsed.sequence)) {
        const yearNumber = Number(year)
        if (Number.isInteger(yearNumber) && typeof serial === "number" && serial >= 1) {
          sequence[yearNumber] = Math.floor(serial)
        }
      }
    }
    const invoices = Array.isArray(parsed.invoices)
      ? parsed.invoices.flatMap((item) => {
          const invoice = parseInvoice(item)
          return invoice ? [invoice] : []
        })
      : []
    return { sequence, invoices }
  } catch {
    return { sequence: {}, invoices: [] }
  }
}

function parseInvoice(value: unknown): Invoice | null {
  if (!value || typeof value !== "object") return null
  const record = value as Partial<Invoice>
  if (!record.id || !record.number || !record.customerName || !Array.isArray(record.lines)) return null
  const lines = record.lines.flatMap((line) => {
    if (!line || typeof line !== "object") return []
    const item = line as Partial<InvoiceLine>
    if (!item.name || typeof item.quantity !== "number") return []
    if (typeof item.unitNet !== "number" || typeof item.amount !== "number") return []
    return [
      {
        name: item.name,
        quantity: item.quantity,
        unitNet: item.unitNet,
        tax: typeof item.tax === "number" ? item.tax : null,
        amount: item.amount,
        discountPercent:
          typeof item.discountPercent === "number" && item.discountPercent > 0 ? item.discountPercent : null,
      },
    ]
  })
  if (lines.length !== record.lines.length || lines.length === 0) return null
  return {
    id: String(record.id),
    number: String(record.number),
    issuedOn: String(record.issuedOn ?? ""),
    dueOn: String(record.dueOn ?? ""),
    periodFrom: String(record.periodFrom ?? ""),
    periodTo: String(record.periodTo ?? ""),
    periodLabel: String(record.periodLabel ?? ""),
    customerName: String(record.customerName),
    customerLines: Array.isArray(record.customerLines) ? record.customerLines.map(String) : [],
    ...(record.accountName ? { accountName: String(record.accountName) } : {}),
    ...(record.subscriberId ? { subscriberId: String(record.subscriberId) } : {}),
    lines,
    comment: record.comment ? String(record.comment) : "",
    source: record.source === "amazon" ? "amazon" : record.source === "example" ? "example" : "subscription",
    taxMode: record.taxMode === "separate" ? "separate" : "included",
    segment: record.segment === "b2b" || record.segment === "b2c" ? record.segment : undefined,
    sentAt: record.sentAt ? String(record.sentAt) : null,
    sentTo: record.sentTo ? String(record.sentTo) : "",
    ...(record.paid === true ? { paid: true } : {}),
  }
}

function addressLines(address: string) {
  return address
    .split(/\n|,/)
    .map((line) => line.trim())
    .filter(Boolean)
}

