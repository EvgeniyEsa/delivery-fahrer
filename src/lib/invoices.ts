import { randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { kockartzHotelIds, listB2bPortals } from "@/lib/b2b-portals"
import { readClosureStore, closedBakeriesOn, subscriberClosedOn } from "@/lib/bakery-closures"
import { todayInBerlin } from "@/lib/delivery-date"
import { eveningOrderKey, listEveningOrders } from "@/lib/evening-orders"
import {
  addDays,
  addWorkingDays,
  closedBillingPeriods,
  firstInvoiceSerial,
  formatGrossInput,
  formatPeriod,
  invoiceNumber,
  invoiceLineFromDraft,
  parseGross,
  type Invoice,
  type InvoiceDraft,
  type InvoiceLine,
} from "@/lib/invoice-math"
import { bakeryHint } from "@/lib/product-photos"
import { bakeryCodeForArticle, bakeryForArticle, describeProduct, normalizeArticle } from "@/lib/product-article"
import { formatPrice, type CatalogProduct } from "@/lib/product-types"
import { deliverInvoice } from "@/lib/invoice-mail"
import { listProducts } from "@/lib/products"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { listSubscribers } from "@/lib/subscribers"
import type { Subscriber, SubscriberProduct } from "@/lib/subscriber-types"

const LEDGER_FILE = path.join(process.cwd(), "data", "invoices.json")
const LEDGER_NAME = "invoices.json"
const BILLING_START = "2026-11-01"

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
  "halbes oberlaender geschnitten": "oberlaender 1000g",
  "schoko streusel brotchen": "schoko streuselbrotchen",
}

const VENDOR_RANK: Record<string, number> = {
  Heidbüchel: 0,
  Moss: 1,
  Kockartz: 2,
}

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
    if (invoiceYear !== year || invoiceMonth !== month) return []
    return [
      {
        id: invoice.id,
        number: invoice.number,
        customerName: invoice.customerName,
        email: emails.get(clientKey(invoice.customerName)) ?? "",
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
  const pending = items.filter((item) => item.email && !item.sentAt)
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
    invoice.sentAt = new Date().toISOString()
    invoice.sentTo = item.email
    sent += 1
  }
  if (sent > 0) await persistLedger(ledger)
  return {
    ok: true as const,
    sent,
    skipped: items.filter((item) => !item.email).length,
  }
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
  const [portals, eveningOrders] = await Promise.all([listB2bPortals(), listEveningOrders()])
  const context = {
    subscribers,
    catalog,
    portals,
    eveningOrders,
    index: priceIndex(catalog),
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
  let created = 0
  for (const [key, cards] of groups) {
    const segment = cards.some((card) => card.segment === "b2b") ? "b2b" : "b2c"
    for (const period of closedBillingPeriods(segment, today, BILLING_START)) {
      const exists = ledger.invoices.some(
        (invoice) =>
          sameInvoiceClient(invoice.customerName, cards[0]?.name ?? "") &&
          invoice.periodFrom === period.from &&
          invoice.periodTo === period.to,
      )
      if (exists) continue
      const draft = await composeInvoiceDraft(context, key, period.from, period.to)
      if (!draft.ok) continue
      const missing = draft.draft.lines.filter((line) => !line.gross)
      if (missing.length > 0) {
        waiting.push({
          customerName: draft.draft.customerName,
          periodLabel: draft.draft.periodLabel,
          reason: missing.map((line) => `${line.name}: ${line.note || "нет цены"}`).join("; "),
          segment,
        })
        continue
      }
      const lines = draft.draft.lines.flatMap((line) => {
        const gross = parseGross(line.gross)
        return gross == null ? [] : [invoiceLineFromDraft(line, gross, draft.draft.discountPercent)]
      })
      if (lines.length !== draft.draft.lines.length) continue
      const year = Number(draft.draft.issuedOn.slice(0, 4))
      const serial = nextSerial(ledger.sequence, year, ledger.invoices)
      ledger.sequence[year] = serial + 1
      ledger.invoices.push({
        id: randomUUID(),
        number: invoiceNumber(year, serial),
        issuedOn: draft.draft.issuedOn,
        dueOn: draft.draft.dueOn,
        periodFrom: draft.draft.periodFrom,
        periodTo: draft.draft.periodTo,
        periodLabel: draft.draft.periodLabel,
        customerName: draft.draft.customerName,
        customerLines: draft.draft.customerLines,
        lines,
        comment: "",
        source: "subscription",
        taxMode: "included",
        segment: draft.draft.segment,
      })
      created += 1
    }
  }
  if (created > 0) await persistLedger(ledger)
  return { created, waiting }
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
  const [portals, eveningOrders] = await Promise.all([listB2bPortals(), listEveningOrders()])
  return await composeInvoiceDraft(
    { subscribers, portals, eveningOrders, index: priceIndex(catalog) },
    input.clientKey,
    input.from,
    input.to,
  )
}

async function composeInvoiceDraft(
  context: {
    subscribers: Subscriber[]
    portals: Awaited<ReturnType<typeof listB2bPortals>>
    eveningOrders: Awaited<ReturnType<typeof listEveningOrders>>
    index: ReturnType<typeof priceIndex>
  },
  clientKeyValue: string,
  from: string,
  to: string,
): Promise<{ ok: true; draft: InvoiceDraft } | { ok: false; error: string }> {
  const { subscribers, portals, eveningOrders, index } = context
  const closures = await readClosureStore()
  const named = subscribers.filter((subscriber) => clientKey(subscriber.name) === clientKeyValue)
  if (named.length === 0) return { ok: false, error: "Клиент не найден." }
  const cards = named.filter((subscriber) => !subscriber.archivedAt)
  if (cards.length === 0) {
    return { ok: false, error: "Клиент в архиве. Верните карточку, чтобы выставить счёт." }
  }

  const portalBakery = new Map(portals.map((portal) => [portal.subscriberId, portal.bakery]))
  const hotelIds = kockartzHotelIds(portals)
  const deliveryDays = new Set<string>()
  const buckets = new Map<
    string,
    { key: string; name: string; quantity: number; quotes: Quote[]; missing: boolean }
  >()
  const active: Subscriber[] = []

  function addProduct(product: SubscriberProduct, times: number, hint: string) {
    if (product.quantity <= 0 || times <= 0) return
    const described = describeProduct(product)
    const name = described.name || product.name.trim()
    const article = normalizeArticle(described.article || product.article || "")
    const key = article ? `product:${article}:${normalizeName(name)}` : `product:${normalizeName(name)}`
    const vendor = described.bakery || hint
    const quotes = quotesFor(index, product, vendor)
    const bucket = buckets.get(key) ?? { key, name, quantity: 0, quotes: [], missing: false }
    bucket.quantity += product.quantity * times
    if (quotes.length === 0) bucket.missing = true
    else bucket.quotes.push(...quotes)
    buckets.set(key, bucket)
  }

  for (const card of cards) {
    const hint = bakeryHint(card.comment)
    if (hotelIds.has(card.id)) {
      let ordered = false
      for (let date = from; date <= to; date = addDays(date, 1)) {
        const lines = eveningOrders.get(eveningOrderKey(card.id, date)) ?? []
        if (lines.length === 0 || lieferscheinClosed(lines, date, closures)) continue
        ordered = true
        deliveryDays.add(date)
        for (const line of lines) addProduct(line, 1, "Kockartz")
      }
      if (ordered) active.push(card)
      continue
    }

    const dates = card.deliveryDates.filter(
      (date) => date >= from && date <= to && !subscriberClosedOn(card, date, closures),
    )
    if (dates.length > 0) {
      active.push(card)
      for (const date of dates) deliveryDays.add(date)
      for (const product of card.products) addProduct(product, dates.length, hint)
    }
    if (portalBakery.get(card.id) !== "Moss") continue
    const standing = new Set(dates)
    let extra = false
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (standing.has(date)) continue
      const lines = eveningOrders.get(eveningOrderKey(card.id, date)) ?? []
      if (lines.length === 0 || lieferscheinClosed(lines, date, closures)) continue
      extra = true
      deliveryDays.add(date)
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
  let periodFrom = days[0] ?? from
  let periodTo = days[days.length - 1] ?? to
  if (segment === "b2c") {
    const [year, month] = from.split("-")
    const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()
    periodFrom = `${year}-${month}-01`
    periodTo = `${year}-${month}-${String(last).padStart(2, "0")}`
  }
  const deliveryPrices = [
    ...new Set(active.map((card) => card.deliveryPrice).filter((price) => price != null)),
  ]
  const lines: InvoiceDraft["lines"] = [...buckets.values()].map((bucket) => {
    const prices = uniqueQuotes(bucket.quotes)
    const ready = !bucket.missing && prices.length === 1
    return {
      key: bucket.key,
      name: bucket.name,
      quantity: bucket.quantity,
      gross: ready && prices[0] ? formatGrossInput(prices[0].price) : "",
      note: ready ? "" : priceNote(bucket.missing, prices),
    }
  })

  const discounts = [
    ...new Set(active.map((card) => card.discountPercent).filter((percent) => percent != null)),
  ]
  const discountPercent = discounts.length === 1 && discounts[0] != null ? discounts[0] : 0
  lines.push({
    key: "versand",
    name: "Versand",
    quantity: days.length,
    gross: deliveryPrices.length === 1 && deliveryPrices[0] != null ? formatGrossInput(deliveryPrices[0]) : "",
    note:
      deliveryPrices.length === 1
        ? ""
        : deliveryPrices.length === 0
          ? "Цена доставки не указана — впишите обещанную."
          : "На карточках разные цены доставки — укажите одну.",
  })

  const addresses = [
    ...new Set(
      [...active, ...cards].map((card) => card.address.trim()).filter(Boolean),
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
      customerName: active[0]?.name.trim() || cards[0]?.name.trim() || "",
      customerLines: addressLines(addresses[0] ?? ""),
      issuedOn,
      dueOn,
      periodFrom,
      periodTo,
      periodLabel: formatPeriod(periodFrom, periodTo),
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
}): Promise<{ ok: true; invoice: Invoice } | { ok: false; error: string }> {
  const built = await buildInvoiceDraft(input)
  if (!built.ok) return built
  if (!Number.isFinite(input.discountPercent) || input.discountPercent < 0 || input.discountPercent > 100) {
    return { ok: false, error: "Укажите скидку от 0 до 100." }
  }

  const lines: InvoiceLine[] = []
  for (const line of built.draft.lines) {
    const gross = parseGross(input.prices[line.key] ?? "")
    if (gross == null) return { ok: false, error: `Укажите цену: ${line.name}.` }
    lines.push(invoiceLineFromDraft(line, gross, input.discountPercent))
  }

  const ledger = await loadLedger()
  const year = Number(built.draft.issuedOn.slice(0, 4))
  const serial = nextSerial(ledger.sequence, year, ledger.invoices)
  ledger.sequence[year] = serial + 1
  const invoice: Invoice = {
    id: randomUUID(),
    number: invoiceNumber(year, serial),
    issuedOn: built.draft.issuedOn,
    dueOn: built.draft.dueOn,
    periodFrom: built.draft.periodFrom,
    periodTo: built.draft.periodTo,
    periodLabel: built.draft.periodLabel,
    customerName: built.draft.customerName,
    customerLines: built.draft.customerLines,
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
  lines: Array<{ article: string }>,
  date: string,
  closures: Awaited<ReturnType<typeof readClosureStore>>,
) {
  const closed = closedBakeriesOn(date, closures)
  if (closed.size === 0) return false
  const codes = lines.flatMap((line) => {
    const code = bakeryCodeForArticle(line.article)
    return code ? [code] : []
  })
  return codes.length > 0 && codes.every((code) => closed.has(code))
}

function clientKey(name: string) {
  return name.trim().toLocaleLowerCase("ru")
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

function invoiceOrder(number: string) {
  const match = /^R(\d+)-(\d+)$/.exec(number)
  if (!match?.[1] || !match[2]) return 0
  return Number(match[1]) * 100000 + Number(match[2])
}

export async function upcomingInvoiceNumber() {
  const ledger = await loadLedger()
  const year = Number(todayInBerlin().slice(0, 4))
  return invoiceNumber(year, nextSerial(ledger.sequence, year, ledger.invoices))
}

function nextSerial(sequence: Record<number, number>, year: number, invoices: Invoice[]) {
  let serial = Math.max(sequence[year] ?? 0, firstInvoiceSerial(year))
  for (const invoice of invoices) {
    const match = /^R(\d+)-(\d+)$/.exec(invoice.number)
    if (!match?.[1] || !match[2]) continue
    const invoiceYear = 2000 + Number(match[1])
    if (invoiceYear !== year) continue
    serial = Math.max(serial, Number(match[2]) + 1)
  }
  return serial
}

async function loadLedger(): Promise<Ledger> {
  const [localText, remoteText] = await Promise.all([readLocalLedger(), readStoredText(LEDGER_NAME)])
  const local = parseLedger(localText)
  const remote = parseLedger(remoteText)
  const invoices = new Map<string, Invoice>()
  for (const invoice of [...remote.invoices, ...local.invoices]) {
    const key = `${clientKey(invoice.customerName)}|${invoice.periodFrom}|${invoice.periodTo}`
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
    lines,
    comment: record.comment ? String(record.comment) : "",
    source: "subscription",
    taxMode: record.taxMode === "separate" ? "separate" : "included",
    segment: record.segment === "b2b" || record.segment === "b2c" ? record.segment : undefined,
    sentAt: record.sentAt ? String(record.sentAt) : null,
    sentTo: record.sentTo ? String(record.sentTo) : "",
  }
}

function addressLines(address: string) {
  return address
    .split(/\n|,/)
    .map((line) => line.trim())
    .filter(Boolean)
}

