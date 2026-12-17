import { readStoredText, writeDataText } from "@/lib/stored-json"
import { addDays, roundMoney, type Invoice, type InvoiceLine } from "@/lib/invoice-math"

const FILE = "amazon-orders.json"
const PAGE_LIMIT = 10

export type AmazonItem = {
  title: string
  sku: string
  asin: string
  quantity: number
  amount: number | null
}

export type AmazonOrder = {
  orderId: string
  createdOn: string
  updatedAt: string
  marketplace: string
  status: string
  business: boolean
  buyerName: string
  companyName: string
  address: string[]
  currency: string
  total: number | null
  items: AmazonItem[]
}

export type AmazonStore = {
  syncedAt: string | null
  cursor: string | null
  orders: AmazonOrder[]
}

export function amazonConfigured() {
  return Boolean(clientId() && clientSecret() && refreshToken())
}

export async function readAmazonStore(): Promise<AmazonStore> {
  const remote = await readStoredText(FILE)
  if (!remote) return { syncedAt: null, cursor: null, orders: [] }
  return parseStore(remote)
}

export function amazonStats(orders: AmazonOrder[]) {
  const totals = new Map<string, number>()
  let business = 0
  let withInvoice = 0
  for (const order of orders) {
    if (order.business) business += 1
    if (amazonInvoice(order)) withInvoice += 1
    if (order.total == null || !order.currency) continue
    totals.set(order.currency, roundMoney((totals.get(order.currency) ?? 0) + order.total))
  }
  return {
    count: orders.length,
    business,
    withInvoice,
    totals: [...totals.entries()].sort(([left], [right]) => left.localeCompare(right)),
  }
}

export function amazonInvoice(order: AmazonOrder): Invoice | null {
  if (!order.business) return null
  const customerName = order.companyName || order.buyerName
  if (!customerName || order.currency !== "EUR") return null
  const lines = invoiceLines(order)
  if (lines.length === 0) return null
  const issuedOn = order.createdOn || new Date().toISOString().slice(0, 10)
  return {
    id: `amazon:${order.orderId}`,
    number: `AZ-${order.orderId}`,
    issuedOn,
    dueOn: addDays(issuedOn, 7),
    periodFrom: issuedOn,
    periodTo: issuedOn,
    periodLabel: issuedOn,
    customerName,
    customerLines: order.address,
    lines,
    comment: `Amazon Business, Bestellung ${order.orderId}`,
    source: "amazon",
    taxMode: "included",
    segment: "b2b",
  }
}

export async function syncAmazonOrders(): Promise<
  { ok: true; imported: number; updated: number; kept: number } | { ok: false; error: string }
> {
  if (!amazonConfigured()) {
    return {
      ok: false,
      error: "Нет ключей Amazon. Добавьте AMAZON_CLIENT_ID, AMAZON_CLIENT_SECRET и AMAZON_REFRESH_TOKEN.",
    }
  }

  const current = await readAmazonStore()
  const started = new Date().toISOString()
  let fetched: AmazonOrder[]
  try {
    fetched = await fetchOrders(current.cursor)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Amazon не ответил" }
  }

  const byId = new Map(current.orders.map((order) => [order.orderId, order]))
  let imported = 0
  let updated = 0
  for (const order of fetched) {
    if (!byId.has(order.orderId)) imported += 1
    else updated += 1
    byId.set(order.orderId, order)
  }
  const orders = [...byId.values()].sort((left, right) => right.createdOn.localeCompare(left.createdOn))
  const stored: AmazonStore = { syncedAt: started, cursor: started, orders }
  const written = await writeDataText(FILE, `${JSON.stringify(stored)}\n`)
  if (!written) return { ok: false, error: "Не удалось записать заказы Amazon в Supabase." }
  return { ok: true, imported, updated, kept: orders.length }
}

async function fetchOrders(cursor: string | null) {
  const token = await accessToken()
  const endpoint = (process.env.AMAZON_SP_API_ENDPOINT?.trim() || "https://sellingpartnerapi-eu.amazon.com").replace(/\/$/, "")
  const marketplace = process.env.AMAZON_MARKETPLACE_ID?.trim() || "A1PA6795UKMFR9"
  const since = cursor || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
  try {
    return await fetchOrderPages(token, endpoint, marketplace, cursor, since, "BUYER,RECIPIENT,PROCEEDS,TAX")
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (!/403|unauthorized|forbidden|restricted/i.test(message)) throw error
    return fetchOrderPages(token, endpoint, marketplace, cursor, since, "PROCEEDS")
  }
}

async function fetchOrderPages(
  token: string,
  endpoint: string,
  marketplace: string,
  cursor: string | null,
  since: string,
  includedData: string,
) {
  const orders: AmazonOrder[] = []
  let paginationToken = ""

  for (let page = 0; page < PAGE_LIMIT; page += 1) {
    const query = new URLSearchParams({
      marketplaceIds: marketplace,
      maxResultsPerPage: "100",
      includedData,
    })
    if (paginationToken) query.set("paginationToken", paginationToken)
    else if (cursor) query.set("lastUpdatedAfter", since)
    else query.set("createdAfter", since)

    const response = await fetch(`${endpoint}/orders/2026-01-01/orders?${query}`, {
      headers: {
        "x-amz-access-token": token,
        "user-agent": "Broetli/1.0 (Language=TypeScript)",
      },
      cache: "no-store",
    })
    const payload = (await response.json().catch(() => null)) as unknown
    if (!response.ok) throw new Error(amazonError(payload, response.status))
    const record = asRecord(payload)
    const batch = Array.isArray(record.orders) ? record.orders : []
    for (const item of batch) {
      const order = parseOrder(item)
      if (order) orders.push(order)
    }
    const pagination = asRecord(record.pagination)
    const next = text(pagination.nextToken)
    if (!next) break
    paginationToken = next
  }

  return orders
}

async function accessToken() {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken(),
    client_id: clientId(),
    client_secret: clientSecret(),
  })
  const response = await fetch("https://api.amazon.com/auth/o2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  })
  const payload = (await response.json().catch(() => null)) as unknown
  const token = text(asRecord(payload).access_token)
  if (!response.ok || !token) throw new Error(amazonError(payload, response.status) || "Amazon не выдал доступ")
  return token
}

function parseOrder(value: unknown): AmazonOrder | null {
  const order = asRecord(value)
  const orderId = text(order.orderId)
  if (!orderId) return null
  const buyer = asRecord(order.buyer)
  const tax = asRecord(order.tax)
  const proceeds = asRecord(order.proceeds)
  const channel = asRecord(order.salesChannel)
  const fulfillment = asRecord(order.fulfillment)
  const programs = arrayOf(order.programs).map(text).filter(Boolean)
  const items = arrayOf(order.orderItems).flatMap((item) => {
    const line = parseItem(item)
    return line ? [line] : []
  })
  const company = text(buyer.buyerCompanyName) || buyerCompany(tax)
  return {
    orderId,
    createdOn: dateOnly(text(order.createdTime)),
    updatedAt: text(order.lastUpdatedTime),
    marketplace: text(channel.marketplaceName),
    status: text(fulfillment.fulfillmentStatus),
    business: programs.includes("AMAZON_BUSINESS"),
    buyerName: text(buyer.buyerName),
    companyName: company,
    address: addressLines(asRecord(asRecord(order.recipient).deliveryAddress)),
    currency: text(asRecord(proceeds.grandTotal).currencyCode),
    total: money(asRecord(proceeds.grandTotal).amount),
    items,
  }
}

function parseItem(value: unknown): AmazonItem | null {
  const item = asRecord(value)
  const product = asRecord(item.product)
  const title = text(product.title)
  const quantity = number(item.quantityOrdered)
  if (!title || quantity == null || quantity < 1) return null
  return {
    title,
    sku: text(product.sellerSku),
    asin: text(product.asin),
    quantity,
    amount: money(asRecord(asRecord(item.proceeds).proceedsTotal).amount),
  }
}

function invoiceLines(order: AmazonOrder): InvoiceLine[] {
  const priced = order.items.filter((item) => item.amount != null)
  if (priced.length === order.items.length && priced.length > 0) {
    return priced.flatMap((item) => {
      const amount = item.amount
      if (amount == null) return []
      return [line(item.title, item.quantity, amount)]
    })
  }
  if (order.total == null) return []
  const names = order.items.map((item) => `${item.title} × ${item.quantity}`).join(", ")
  return [line(names || `Amazon ${order.orderId}`, 1, order.total)]
}

function line(name: string, quantity: number, amount: number): InvoiceLine {
  return {
    name,
    quantity,
    unitNet: roundMoney(amount / quantity),
    tax: null,
    amount: roundMoney(amount),
    discountPercent: null,
  }
}

function buyerCompany(tax: Record<string, unknown>) {
  for (const item of arrayOf(tax.taxRegistrations)) {
    const registration = asRecord(item)
    if (text(registration.entityType) !== "BUYER") continue
    const name = text(registration.legalName)
    if (name) return name
  }
  return ""
}

function addressLines(address: Record<string, unknown>) {
  return [
    text(address.name),
    text(address.addressLine1),
    text(address.addressLine2),
    [text(address.postalCode), text(address.city)].filter(Boolean).join(" "),
    text(address.countryCode),
  ].filter(Boolean)
}

function parseStore(raw: string): AmazonStore {
  try {
    const parsed = asRecord(JSON.parse(raw))
    const orders = arrayOf(parsed.orders).flatMap((item) => {
      const order = parseStoredOrder(item)
      return order ? [order] : []
    })
    return {
      syncedAt: text(parsed.syncedAt) || null,
      cursor: text(parsed.cursor) || null,
      orders,
    }
  } catch {
    return { syncedAt: null, cursor: null, orders: [] }
  }
}

function parseStoredOrder(value: unknown): AmazonOrder | null {
  const order = asRecord(value)
  const orderId = text(order.orderId)
  if (!orderId) return null
  const items = arrayOf(order.items).flatMap((item) => {
    const line = asRecord(item)
    const title = text(line.title)
    const quantity = number(line.quantity)
    if (!title || quantity == null || quantity < 1) return []
    return [{
      title,
      sku: text(line.sku),
      asin: text(line.asin),
      quantity,
      amount: money(line.amount),
    }]
  })
  return {
    orderId,
    createdOn: text(order.createdOn),
    updatedAt: text(order.updatedAt),
    marketplace: text(order.marketplace),
    status: text(order.status),
    business: order.business === true,
    buyerName: text(order.buyerName),
    companyName: text(order.companyName),
    address: arrayOf(order.address).map(text).filter(Boolean),
    currency: text(order.currency),
    total: money(order.total),
    items,
  }
}

function amazonError(payload: unknown, status: number) {
  const errors = arrayOf(asRecord(payload).errors)
  const message = errors.map((item) => text(asRecord(item).message)).filter(Boolean).join("; ")
  return message || text(asRecord(payload).error_description) || `Amazon ответил ${status}`
}

function dateOnly(value: string) {
  return value.length >= 10 ? value.slice(0, 10) : ""
}

function money(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return roundMoney(value)
  if (typeof value !== "string" || !value.trim()) return null
  const amount = Number(value)
  return Number.isFinite(amount) ? roundMoney(amount) : null
}

function number(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value)) return value
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value)
  return null
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function arrayOf(value: unknown) {
  return Array.isArray(value) ? value : []
}

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function clientId() {
  return process.env.AMAZON_CLIENT_ID?.trim() ?? ""
}

function clientSecret() {
  return process.env.AMAZON_CLIENT_SECRET?.trim() ?? ""
}

function refreshToken() {
  return process.env.AMAZON_REFRESH_TOKEN?.trim() ?? ""
}
