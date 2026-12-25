import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { readStoredText, writeDataText } from "./stored-json.ts"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const ITEMS_OBJECT = "amazon-sp-order-items.json"
const ORDERS_OBJECT = "amazon-sp-orders.json"

const LWA_URL = "https://api.amazon.com/auth/o2/token"
const CACHE_PATH = localDataPath("amazon-sp-orders.json")
const ITEMS_PATH = localDataPath("amazon-sp-order-items.json")
export const AMAZON_ORDERS_CACHE_MS = 15 * 60 * 1000
const DEFAULT_ENDPOINT = "https://sellingpartnerapi-eu.amazon.com"
const DEFAULT_MARKETPLACE = "A1PA6795UKMFR9"
const CREATED_AFTER = "2010-01-01T00:00:00Z"
const PAGE_LIMIT = 200

export type AmazonSpOrder = {
  orderId: string
  date: string
  status: string
  amount: string | null
  currency: string
}

export type AmazonSpOrderItem = {
  title: string
  quantity: number
  asin: string
}

export type AmazonSpOrdersResult =
  | { ok: true; orders: AmazonSpOrder[]; complete: boolean; fromCache?: boolean }
  | { ok: false; error: string }

export type AmazonOrderCache = {
  savedAt: number
  orders: AmazonSpOrder[]
  complete: boolean
}

export type AmazonOrderCacheStore = {
  read: () => Promise<AmazonOrderCache | null>
  write: (cache: AmazonOrderCache) => Promise<void>
}

type Env = Record<string, string | undefined>
type FetchLike = typeof fetch

export async function getLwaAccessToken(env: Env = process.env, fetchImpl: FetchLike = fetch) {
  const clientId = text(env.AMAZON_CLIENT_ID)
  const clientSecret = text(env.AMAZON_CLIENT_SECRET)
  const refreshToken = text(env.AMAZON_REFRESH_TOKEN)
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Нет ключей Amazon.")
  }

  const response = await fetchImpl(LWA_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
    cache: "no-store",
  })
  const payload = (await response.json().catch(() => null)) as unknown
  const token = text(asRecord(payload).access_token)
  if (!response.ok || !token) {
    throw new Error(publicError(payload, response.status, [clientId, clientSecret, refreshToken]))
  }
  return token
}

export async function readSavedAmazonOrders(cacheStore?: AmazonOrderCacheStore): Promise<AmazonSpOrdersResult> {
  const saved = await (cacheStore ?? liveOrderCache).read()
  if (!saved) return { ok: false, error: "Нет сохранённых заказов Amazon." }
  return { ok: true, orders: saved.orders, complete: saved.complete, fromCache: true }
}

export async function getOrders(
  env: Env = process.env,
  now = Date.now(),
  fetchImpl: FetchLike = fetch,
  cacheStore?: AmazonOrderCacheStore,
): Promise<AmazonSpOrdersResult> {
  const store = cacheStore ?? (fetchImpl === fetch ? liveOrderCache : null)
  const saved = store ? await store.read() : null
  if (saved && now - saved.savedAt < AMAZON_ORDERS_CACHE_MS) {
    return { ok: true, orders: saved.orders, complete: saved.complete }
  }
  const secrets = [text(env.AMAZON_CLIENT_ID), text(env.AMAZON_CLIENT_SECRET), text(env.AMAZON_REFRESH_TOKEN)]
  let token = ""
  try {
    token = await getLwaAccessToken(env, fetchImpl)
  } catch (error) {
    if (saved && saved.orders.length > 0) {
      return { ok: true, orders: saved.orders, complete: saved.complete, fromCache: true }
    }
    return { ok: false, error: error instanceof Error ? redact(error.message, secrets) : "Amazon не выдал доступ" }
  }

  const endpoint = (text(env.AMAZON_SP_API_ENDPOINT) || DEFAULT_ENDPOINT).replace(/\/$/, "")
  const marketplace = text(env.AMAZON_MARKETPLACE_ID) || DEFAULT_MARKETPLACE
  const orders: AmazonSpOrder[] = []
  let nextToken = ""
  let complete = true

  try {
    for (let page = 0; page < PAGE_LIMIT; page += 1) {
      const query = nextToken
        ? new URLSearchParams({ NextToken: nextToken })
        : new URLSearchParams({
            MarketplaceIds: marketplace,
            CreatedAfter: CREATED_AFTER,
            MaxResultsPerPage: "100",
          })
      const response = await fetchOrdersPage(fetchImpl, `${endpoint}/orders/v0/orders?${query}`, token, saved && saved.orders.length > 0 ? 1 : 6)
      const payload = (await response.json().catch(() => null)) as unknown
      if (!response.ok) throw new Error(publicError(payload, response.status, [...secrets, token]))
      const record = asRecord(asRecord(payload).payload ?? payload)
      const batch = Array.isArray(record.Orders) ? record.Orders : []
      for (const item of batch) {
        const order = parseOrder(item)
        if (order) orders.push(order)
      }
      nextToken = text(record.NextToken)
      if (!nextToken) break
      if (page === PAGE_LIMIT - 1) complete = false
    }
  } catch (error) {
    if (saved && saved.orders.length > 0) {
      return { ok: true, orders: saved.orders, complete: saved.complete, fromCache: true }
    }
    return {
      ok: false,
      error: error instanceof Error ? redact(error.message, [...secrets, token]) : "Amazon не отдал заказы",
    }
  }

  const result = { ok: true as const, orders, complete }
  if (store) await store.write({ savedAt: now, orders, complete })
  return result
}

export function readCachedOrderItems(): Record<string, AmazonSpOrderItem[]> {
  try {
    return parseItemsCache(JSON.parse(readFileSync(ITEMS_PATH, "utf8")))
  } catch {
    return {}
  }
}

export async function loadOrderItems(): Promise<Record<string, AmazonSpOrderItem[]>> {
  const local = readCachedOrderItems()
  let remote: Record<string, AmazonSpOrderItem[]> = {}
  try {
    const text = await readStoredText(ITEMS_OBJECT)
    if (text) remote = parseItemsCache(JSON.parse(text))
  } catch {
    remote = {}
  }
  return { ...remote, ...local }
}

async function saveOrderItems(items: Record<string, AmazonSpOrderItem[]>) {
  writeItemsCache(items)
  await writeDataText(ITEMS_OBJECT, `${JSON.stringify({ items })}\n`)
}

export function parseItemsCache(value: unknown): Record<string, AmazonSpOrderItem[]> {
  const record = asRecord(value)
  const nested = asRecord(record.items)
  const source = Object.keys(nested).length > 0 ? nested : record
  const out: Record<string, AmazonSpOrderItem[]> = {}
  for (const [orderId, entry] of Object.entries(source)) {
    if (orderId === "items" || orderId === "savedAt") continue
    const lines = itemLines(entry)
    if (!lines) continue
    out[orderId] = lines.flatMap((line) => {
      const parsed = parseCachedItem(line)
      return parsed ? [parsed] : []
    })
  }
  return out
}

export function parseAmazonOrderItemPayload(payload: unknown) {
  const record = asRecord(asRecord(payload).payload ?? payload)
  const batch = Array.isArray(record.OrderItems) ? record.OrderItems : []
  return {
    items: batch.flatMap((item) => {
      const parsed = parseApiItem(item)
      return parsed ? [parsed] : []
    }),
    nextToken: text(record.NextToken),
  }
}

export async function fetchOrderItems(
  orderId: string,
  token: string,
  endpoint: string,
  fetchImpl: FetchLike,
  secrets: string[] = [],
) {
  const items: AmazonSpOrderItem[] = []
  let nextToken = ""
  for (let page = 0; page < 20; page += 1) {
    const query = nextToken ? `?${new URLSearchParams({ NextToken: nextToken })}` : ""
    const response = await fetchOrdersPage(
      fetchImpl,
      `${endpoint}/orders/v0/orders/${encodeURIComponent(orderId)}/orderItems${query}`,
      token,
    )
    const payload = (await response.json().catch(() => null)) as unknown
    if (!response.ok) throw new Error(publicError(payload, response.status, [...secrets, token]))
    const parsed = parseAmazonOrderItemPayload(payload)
    items.push(...parsed.items)
    nextToken = parsed.nextToken
    if (!nextToken) break
  }
  return items
}

export async function refreshMissingOrderItems(
  orderIds: string[],
  env: Env = process.env,
  fetchImpl: FetchLike = fetch,
  initial?: Record<string, AmazonSpOrderItem[]>,
  pauseMs = 0,
) {
  const cache = initial ?? (fetchImpl === fetch ? readCachedOrderItems() : {})
  const missing = [...new Set(orderIds)].filter((orderId) => !Object.hasOwn(cache, orderId))
  if (missing.length === 0) return { cached: Object.keys(cache).length, fetched: 0 }
  const secrets = [text(env.AMAZON_CLIENT_ID), text(env.AMAZON_CLIENT_SECRET), text(env.AMAZON_REFRESH_TOKEN)]
  const token = await getLwaAccessToken(env, fetchImpl)
  const endpoint = (text(env.AMAZON_SP_API_ENDPOINT) || DEFAULT_ENDPOINT).replace(/\/$/, "")
  let fetched = 0
  for (const orderId of missing) {
    if (fetched > 0 && pauseMs > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    cache[orderId] = await fetchOrderItems(orderId, token, endpoint, fetchImpl, secrets)
    fetched += 1
    if (fetchImpl === fetch) writeItemsCache(cache)
  }
  return { cached: Object.keys(cache).length, fetched }
}

export async function fillMissingOrderItems(
  orderIds: string[],
  limit: number,
  env: Env = process.env,
  fetchImpl: FetchLike = fetch,
  initial?: Record<string, AmazonSpOrderItem[]>,
  pauseMs = 2000,
) {
  const cache = { ...(initial ?? (fetchImpl === fetch ? await loadOrderItems() : {})) }
  const ids = [...new Set(orderIds)]
  const missing = ids.filter((orderId) => !Object.hasOwn(cache, orderId))
  const batch = missing.slice(0, Math.max(0, limit))
  if (batch.length > 0) {
    await refreshMissingOrderItems(batch, env, fetchImpl, cache, pauseMs)
  }
  if (fetchImpl === fetch) await saveOrderItems(cache)
  return {
    remaining: ids.filter((orderId) => !Object.hasOwn(cache, orderId)).length,
    items: cache,
  }
}

export function parseOrderCacheFile(value: unknown): AmazonOrderCache | null {
  const record = asRecord(value)
  const savedAt = typeof record.savedAt === "number" ? record.savedAt : 0
  const orders = Array.isArray(record.orders) ? record.orders.flatMap((item) => {
    const order = parseOrderCache(item)
    return order ? [order] : []
  }) : []
  if (!savedAt || orders.length === 0) return null
  return { savedAt, orders, complete: record.complete !== false }
}

function readLocalOrderCache(): AmazonOrderCache | null {
  try {
    return parseOrderCacheFile(JSON.parse(readFileSync(CACHE_PATH, "utf8")))
  } catch {
    return null
  }
}

async function readOrderCache(): Promise<AmazonOrderCache | null> {
  const local = readLocalOrderCache()
  if (local) return local
  try {
    const remote = await readStoredText(ORDERS_OBJECT)
    if (!remote) return null
    return parseOrderCacheFile(JSON.parse(remote))
  } catch {
    return null
  }
}

async function writeOrderCache(cache: AmazonOrderCache) {
  try {
    mkdirSync(localDataDir(), { recursive: true })
    writeFileSync(CACHE_PATH, `${JSON.stringify(cache)}\n`)
  } catch {
    // Railway keeps the durable copy in app-data.
  }
  await writeDataText(ORDERS_OBJECT, `${JSON.stringify(cache)}\n`)
}

const liveOrderCache: AmazonOrderCacheStore = {
  read: readOrderCache,
  write: writeOrderCache,
}

function itemLines(entry: unknown) {
  if (Array.isArray(entry)) return entry
  const record = asRecord(entry)
  if (Array.isArray(record.items)) return record.items
  if (Array.isArray(record.OrderItems)) return record.OrderItems
  return null
}

function writeItemsCache(items: Record<string, AmazonSpOrderItem[]>) {
  mkdirSync(localDataDir(), { recursive: true })
  const temporary = `${ITEMS_PATH}.tmp`
  writeFileSync(temporary, `${JSON.stringify({ items })}\n`)
  renameSync(temporary, ITEMS_PATH)
}

function parseCachedItem(value: unknown): AmazonSpOrderItem | null {
  const item = asRecord(value)
  const title = text(item.title) || text(item.Title)
  if (!title) return null
  const rawQuantity = item.quantity ?? item.QuantityOrdered
  const quantity = typeof rawQuantity === "number" ? rawQuantity : Number(text(rawQuantity))
  return {
    title,
    quantity: Number.isFinite(quantity) ? quantity : 0,
    asin: text(item.asin) || text(item.ASIN),
  }
}

function parseApiItem(value: unknown): AmazonSpOrderItem | null {
  const item = asRecord(value)
  const title = text(item.Title)
  if (!title) return null
  const quantity = typeof item.QuantityOrdered === "number" ? item.QuantityOrdered : Number(text(item.QuantityOrdered))
  return { title, quantity: Number.isFinite(quantity) ? quantity : 0, asin: text(item.ASIN) }
}

function parseOrderCache(value: unknown): AmazonSpOrder | null {
  const order = asRecord(value)
  const orderId = text(order.orderId)
  if (!orderId) return null
  return {
    orderId,
    date: text(order.date),
    status: text(order.status),
    amount: text(order.amount) || null,
    currency: text(order.currency),
  }
}

async function fetchOrdersPage(fetchImpl: FetchLike, url: string, token: string, attempts = 6) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetchImpl(url, {
      headers: {
        "x-amz-access-token": token,
        accept: "application/json",
      },
      cache: "no-store",
    })
    if (response.status !== 429) return response
    if (attempt === attempts - 1) break
    const retryAfter = Number(response.headers.get("retry-after"))
    const seconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 2
    await new Promise((resolve) => setTimeout(resolve, Math.min(seconds, 30) * 1000))
  }
  throw new Error("Amazon ограничил частоту запросов")
}

function parseOrder(value: unknown): AmazonSpOrder | null {
  const order = asRecord(value)
  const orderId = text(order.AmazonOrderId)
  if (!orderId) return null
  const total = asRecord(order.OrderTotal)
  const amount = text(total.Amount)
  return {
    orderId,
    date: text(order.PurchaseDate),
    status: text(order.OrderStatus),
    amount: amount || null,
    currency: text(total.CurrencyCode),
  }
}

function publicError(payload: unknown, status: number, secrets: string[]) {
  const record = asRecord(payload)
  const errors = Array.isArray(record.errors) ? record.errors : []
  const first = asRecord(errors[0])
  const message =
    text(first.message) || text(record.error_description) || text(record.error) || `Amazon ответил ${status}`
  return redact(message, secrets)
}

function redact(message: string, secrets: string[]) {
  let out = message
  for (const secret of secrets) {
    if (secret.length >= 8) out = out.split(secret).join("[скрыто]")
  }
  return out.replace(/Atzr\|[A-Za-z0-9_|-]+/g, "[скрыто]").replace(/amzn1\.[A-Za-z0-9./_-]+/g, "[скрыто]")
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}
