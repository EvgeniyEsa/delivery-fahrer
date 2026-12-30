import { driverPreview, previewName } from "./data-scope.ts"
import { parseShopifyDeliveryDate, todayInBerlin } from "./delivery-date.ts"
import { chunks, mapLimited, sharedState } from "./shared-load.ts"
import { createFactSync, type FactSnapshot } from "./shopify-fact-sync.ts"
import { parseShopifyFacts } from "./shopify-facts-store.ts"
import { readStoredText, writeDataText } from "./stored-json.ts"

const SHOPIFY_API_VERSION = "2026-10"
const DEFAULT_ORDER_LIMIT = 50

export type ShopifyShippingAddress = {
  address1: string | null
  address2: string | null
  city: string | null
  zip: string | null
  country: string | null
  latitude: number | null
  longitude: number | null
}

export type ShopifyOrder = {
  id: string
  name: string
  customer: string | null
  phone: string | null
  deliveryDate: string | null
  shippingAddress: ShopifyShippingAddress | null
}

type ShopifyOrdersPayload = {
  data?: {
    orders?: {
      nodes?: Array<{
        legacyResourceId?: string | null
        id?: string | null
        name?: string | null
        phone?: string | null
        customer?: { displayName?: string | null } | null
        customAttributes?: Array<{ key?: string | null; value?: string | null }> | null
        shippingAddress?: {
          name?: string | null
          phone?: string | null
          address1?: string | null
          address2?: string | null
          city?: string | null
          zip?: string | null
          country?: string | null
          latitude?: number | null
          longitude?: number | null
        } | null
      }>
    }
  }
  errors?: Array<{ message?: string }>
}

const ORDERS_QUERY = `
  query RecentOrders($first: Int!) {
    orders(first: $first, sortKey: CREATED_AT, reverse: true) {
      nodes {
        id
        legacyResourceId
        name
        phone
        customAttributes {
          key
          value
        }
        shippingAddress {
          name
          phone
          address1
          address2
          city
          zip
          country
          latitude
          longitude
        }
      }
    }
  }
`

function getShopifyConfig() {
  const domain = process.env.SHOPIFY_SHOP_DOMAIN
  const accessToken = process.env.SHOPIFY_ACCESS_TOKEN

  if (!domain || !accessToken) {
    throw new Error("SHOPIFY_SHOP_DOMAIN and SHOPIFY_ACCESS_TOKEN must be set")
  }

  const host = domain.replace(/^https?:\/\//, "").replace(/\/$/, "")

  return { host, accessToken }
}

function orderId(node: { legacyResourceId?: string | null; id?: string | null }) {
  if (node.legacyResourceId) return node.legacyResourceId
  const match = node.id?.match(/(\d+)$/)
  return match?.[1] ?? null
}

export async function getShopifyOrders(
  limit = DEFAULT_ORDER_LIMIT,
): Promise<ShopifyOrder[]> {
  const { host, accessToken } = getShopifyConfig()
  const response = await fetch(
    `https://${host}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: ORDERS_QUERY,
        variables: { first: limit },
      }),
      cache: "no-store",
    },
  )

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 200)
    throw new Error(
      `Shopify orders request failed (${response.status})${detail ? `: ${detail}` : ""}`,
    )
  }

  const payload = (await response.json()) as ShopifyOrdersPayload
  const nodes = payload.data?.orders?.nodes

  if (!nodes) {
    const message = payload.errors?.map((error) => error.message).filter(Boolean).join("; ")
    throw new Error(message || "Shopify не вернул заказы")
  }

  return nodes.flatMap((node) => {
    const id = orderId(node)
    if (!id) return []

    const shipping = node.shippingAddress
    const shippingAddress: ShopifyShippingAddress | null = shipping
      ? {
          address1: shipping.address1 ?? null,
          address2: shipping.address2 ?? null,
          city: shipping.city ?? null,
          zip: shipping.zip ?? null,
          country: shipping.country ?? null,
          latitude: shipping.latitude ?? null,
          longitude: shipping.longitude ?? null,
        }
      : null

    return [
      {
        id,
        name: node.name?.trim() || `#${id}`,
        customer:
          node.customer?.displayName?.trim() || shipping?.name?.trim() || null,
        phone: shipping?.phone?.trim() || node.phone?.trim() || null,
        deliveryDate: parseShopifyDeliveryDate(node.customAttributes ?? []),
        shippingAddress,
      },
    ]
  })
}

export function parseOrderComment(note: string | null | undefined) {
  if (!note) return ""
  const lines = note.split("\n").map((line) => line.trim()).filter(Boolean)
  const infoIndex = lines.findIndex((line) => /^info\s*:/i.test(line))
  const body = infoIndex >= 0 ? lines.slice(0, infoIndex) : lines
  return body.filter((line) => !/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(line)).join("\n")
}

export type ShopifyOrderFacts = {
  deliveryDate: string | null
  comment: string
  refunded: boolean
  email: string
  createdAt: string
}

const FACT_BATCH = 100
const FACT_PARALLEL = 4
const FACT_UPDATE_PAGES = 5
const FACT_SYNC_NAME = "shopify-order-facts-sync.json"

type FactNode = {
  legacyResourceId?: string | null
  id?: string | null
  email?: string | null
  createdAt?: string | null
  note?: string | null
  displayFinancialStatus?: string | null
  customAttributes?: Array<{ key?: string | null; value?: string | null }> | null
}

const FACT_FIELDS = `
  id
  legacyResourceId
  email
  createdAt
  note
  displayFinancialStatus
  customAttributes {
    key
    value
  }
`

function factOf(node: FactNode): ShopifyOrderFacts {
  return {
    deliveryDate: parseShopifyDeliveryDate(node.customAttributes ?? []),
    comment: parseOrderComment(node.note),
    refunded: node.displayFinancialStatus === "REFUNDED",
    email: node.email?.trim().toLowerCase() || "",
    createdAt: node.createdAt ?? "",
  }
}

async function fetchFactBatch(chunk: string[]) {
  const payload = await shopifyGraphql<{ orders?: { nodes?: FactNode[] } }>(
    `
      query OrderFacts($query: String!, $first: Int!) {
        orders(first: $first, query: $query) {
          nodes {
            ${FACT_FIELDS}
          }
        }
      }
    `,
    { query: chunk.map((id) => `id:${id}`).join(" OR "), first: chunk.length },
  )
  const nodes = payload.data?.orders?.nodes
  if (!nodes) {
    const message = payload.errors
      ?.map((error) => error.message)
      .filter(Boolean)
      .join("; ")
    throw new Error(message || "Shopify не вернул даты доставки")
  }
  return nodes
}

async function fetchFactsByIds(ids: string[]) {
  const batches = await mapLimited(chunks(ids, FACT_BATCH), FACT_PARALLEL, async (chunk) => {
    try {
      return await fetchFactBatch(chunk)
    } catch (error) {
      const message = error instanceof Error ? error.message : ""
      if (chunk.length <= 20 || !/cost|throttl|429/i.test(message)) throw error
      const nodes: FactNode[] = []
      for (const part of chunks(chunk, 20)) nodes.push(...(await fetchFactBatch(part)))
      return nodes
    }
  })
  const facts = new Map<string, ShopifyOrderFacts>()
  for (const node of batches.flat()) {
    const id = orderId(node)
    if (id) facts.set(id, factOf(node))
  }
  return facts
}

async function fetchFactsUpdatedSince(since: number) {
  const facts = new Map<string, ShopifyOrderFacts>()
  const query = `updated_at:>='${new Date(since).toISOString()}'`
  let after: string | null = null
  for (let page = 0; page < FACT_UPDATE_PAGES; page++) {
    const payload: {
      data?: {
        orders?: { nodes?: FactNode[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string | null } }
      }
      errors?: Array<{ message?: string }>
    } = await shopifyGraphql(
      `
        query UpdatedOrderFacts($query: String!, $first: Int!, $after: String) {
          orders(first: $first, after: $after, query: $query, sortKey: UPDATED_AT) {
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              ${FACT_FIELDS}
            }
          }
        }
      `,
      { query, first: FACT_BATCH, after },
    )
    const orders = payload.data?.orders
    if (!orders?.nodes || !orders.pageInfo || payload.errors?.length) return null
    for (const node of orders.nodes) {
      const id = orderId(node)
      if (id) facts.set(id, factOf(node))
    }
    if (!orders.pageInfo.hasNextPage) return facts
    after = orders.pageInfo.endCursor ?? null
    if (!after) return null
  }
  return null
}

async function loadFactSnapshot(): Promise<FactSnapshot | null> {
  const raw = await readStoredText(previewName(FACT_SYNC_NAME))
  if (!raw) return null
  const parsed = JSON.parse(raw) as { shop?: unknown; syncedAt?: unknown; fullAt?: unknown; facts?: unknown }
  if (parsed.shop !== getShopifyConfig().host) return null
  if (typeof parsed.syncedAt !== "number" || typeof parsed.fullAt !== "number") return null
  const facts = parseShopifyFacts(parsed.facts)
  return facts.size > 0 ? { syncedAt: parsed.syncedAt, fullAt: parsed.fullAt, facts } : null
}

async function saveFactSnapshot(snapshot: FactSnapshot) {
  if (driverPreview()) return false
  return writeDataText(
    FACT_SYNC_NAME,
    JSON.stringify({
      shop: getShopifyConfig().host,
      syncedAt: snapshot.syncedAt,
      fullAt: snapshot.fullAt,
      facts: Object.fromEntries(snapshot.facts),
    }),
  )
}

const factSync = sharedState("shopify-facts", () =>
  createFactSync({
    fetchByIds: fetchFactsByIds,
    fetchUpdatedSince: fetchFactsUpdatedSince,
    load: loadFactSnapshot,
    save: saveFactSnapshot,
    now: () => Date.now(),
    today: () => todayInBerlin(),
  }),
)

export async function getShopifyOrderFacts(shopifyOrderIds: string[]) {
  return factSync.get(shopifyOrderIds)
}

export async function refundedShopifyIds(shopifyOrderIds: string[]) {
  const facts = await getShopifyOrderFacts(shopifyOrderIds)
  return new Set([...facts].flatMap(([id, fact]) => (fact.refunded ? [id] : [])))
}

export async function getShopifyDeliveryDates(shopifyOrderIds: string[]) {
  const facts = await getShopifyOrderFacts(shopifyOrderIds)
  return new Map(
    [...facts].map(([id, fact]) => [id, fact.deliveryDate]),
  )
}

export type ShopifyOrderItem = {
  name: string
  quantity: number
  sku: string
  amount: number | null
}

const ITEM_CACHE_MS = 60_000
const itemState = sharedState("shopify-items", () => ({
  cache: new Map<string, { at: number; items: ShopifyOrderItem[] }>(),
  loading: new Map<string, Promise<void>>(),
}))

export async function getShopifyOrderItems(shopifyOrderIds: string[]) {
  const ids = [...new Set(shopifyOrderIds.filter(Boolean))]
  const now = Date.now()
  const waiting = new Set<Promise<void>>()
  const missing: string[] = []
  for (const id of ids) {
    const cached = itemState.cache.get(id)
    if (cached && now - cached.at < ITEM_CACHE_MS) continue
    const pending = itemState.loading.get(id)
    if (pending) waiting.add(pending)
    else missing.push(id)
  }
  if (missing.length > 0) {
    const load = fetchOrderItems(missing)
      .then((fetched) => {
        const at = Date.now()
        for (const [id, lines] of fetched) itemState.cache.set(id, { at, items: lines })
      })
      .finally(() => {
        for (const id of missing) itemState.loading.delete(id)
      })
    for (const id of missing) itemState.loading.set(id, load)
    waiting.add(load)
  }
  await Promise.all(waiting)

  const items = new Map<string, ShopifyOrderItem[]>()
  for (const id of ids) {
    const cached = itemState.cache.get(id)
    if (cached && Date.now() - cached.at < ITEM_CACHE_MS) items.set(id, cached.items)
  }
  return items
}

async function fetchOrderItems(ids: string[]) {
  const items = new Map<string, ShopifyOrderItem[]>()

  await mapLimited(chunks(ids, 20), 2, async (chunk) => {
    const payload = await shopifyGraphql<{
      orders?: {
        nodes?: Array<{
          legacyResourceId?: string | null
          id?: string | null
          lineItems?: {
            nodes?: Array<{
              name?: string | null
              quantity?: number | null
              sku?: string | null
              discountedTotalSet?: { shopMoney?: { amount?: string | null } | null } | null
              originalTotalSet?: { shopMoney?: { amount?: string | null } | null } | null
            }>
          } | null
        }>
      }
    }>(
      `
        query OrderItems($query: String!) {
          orders(first: 20, query: $query) {
            nodes {
              id
              legacyResourceId
              lineItems(first: 40) {
                nodes {
                  name
                  quantity
                  sku
                  discountedTotalSet {
                    shopMoney {
                      amount
                    }
                  }
                  originalTotalSet {
                    shopMoney {
                      amount
                    }
                  }
                }
              }
            }
          }
        }
      `,
      { query: chunk.map((id) => `id:${id}`).join(" OR ") },
    )
    const nodes = payload.data?.orders?.nodes
    if (!nodes) {
      const message = payload.errors
        ?.map((error) => error.message)
        .filter(Boolean)
        .join("; ")
      throw new Error(message || "Shopify не вернул товары заказа")
    }

    for (const node of nodes) {
      const id = orderId(node)
      if (!id) continue
      items.set(
        id,
        (node.lineItems?.nodes ?? []).flatMap((line) => {
          const name = line.name?.replace(/\s+-\s+Default Title$/i, "").trim() ?? ""
          const quantity = Number(line.quantity)
          if (!name || !Number.isFinite(quantity) || quantity <= 0) return []
          return [{ name, quantity, sku: line.sku?.trim() ?? "", amount: lineAmount(line) }]
        }),
      )
    }
  })

  return items
}

function lineAmount(line: {
  discountedTotalSet?: { shopMoney?: { amount?: string | null } | null } | null
  originalTotalSet?: { shopMoney?: { amount?: string | null } | null } | null
}) {
  const raw =
    line.discountedTotalSet?.shopMoney?.amount ?? line.originalTotalSet?.shopMoney?.amount
  const amount = Number(raw)
  return Number.isFinite(amount) ? amount : null
}

export async function updateShopifyOrderEmail(shopifyOrderId: string, email: string) {
  const gid = `gid://shopify/Order/${shopifyOrderId}`
  const updated = await shopifyGraphql<{
    orderUpdate?: {
      order?: { id?: string | null; email?: string | null } | null
      userErrors?: Array<{ message?: string | null }>
    } | null
  }>(
    `
      mutation UpdateOrderEmail($input: OrderInput!) {
        orderUpdate(input: $input) {
          order {
            id
            email
          }
          userErrors {
            field
            message
          }
        }
      }
    `,
    { input: { id: gid, email } },
  )
  const userErrors = updated.data?.orderUpdate?.userErrors?.flatMap((error) =>
    error.message ? [error.message] : [],
  )
  if (userErrors && userErrors.length > 0) {
    throw new Error(userErrors.join("; "))
  }
  if (!updated.data?.orderUpdate?.order?.id) {
    const message = updated.errors
      ?.map((error) => error.message)
      .filter(Boolean)
      .join("; ")
    throw new Error(message || "Shopify не сохранил почту")
  }
  const saved = updated.data.orderUpdate.order.email?.trim().toLowerCase() || ""
  factSync.patch(shopifyOrderId, { email: saved })
}

export async function updateShopifyDeliveryDate(
  shopifyOrderId: string,
  isoDate: string,
) {
  const slash = formatSlashDate(isoDate)
  const dotted = formatDottedDate(isoDate)
  if (!slash || !dotted) {
    throw new Error("Некорректная дата доставки")
  }

  const gid = `gid://shopify/Order/${shopifyOrderId}`
  const current = await shopifyGraphql<{
    order?: {
      id?: string | null
      note?: string | null
      customAttributes?: Array<{ key?: string | null; value?: string | null }> | null
    } | null
  }>(
    `
      query OrderForDate($id: ID!) {
        order(id: $id) {
          id
          note
          customAttributes {
            key
            value
          }
        }
      }
    `,
    { id: gid },
  )
  const order = current.data?.order
  if (!order?.id) {
    const message = current.errors
      ?.map((error) => error.message)
      .filter(Boolean)
      .join("; ")
    throw new Error(message || "Shopify не нашёл заказ")
  }

  const attributes = (order.customAttributes ?? []).flatMap((attribute) => {
    if (!attribute.key) return []
    if (attribute.key === "Liefertermin") return [{ key: attribute.key, value: slash }]
    if (attribute.key === "DeliveryData") {
      return [
        {
          key: attribute.key,
          value: replaceFirstDateLine(attribute.value ?? "", dotted),
        },
      ]
    }
    return [{ key: attribute.key, value: attribute.value ?? "" }]
  })

  if (!attributes.some((attribute) => attribute.key === "Liefertermin")) {
    attributes.push({ key: "Liefertermin", value: slash })
  }

  const updated = await shopifyGraphql<{
    orderUpdate?: {
      order?: { id?: string | null } | null
      userErrors?: Array<{ message?: string | null }>
    } | null
  }>(
    `
      mutation UpdateOrderDate($input: OrderInput!) {
        orderUpdate(input: $input) {
          order {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `,
    {
      input: {
        id: order.id,
        note: replaceFirstDateLine(order.note ?? "", dotted),
        customAttributes: attributes,
      },
    },
  )
  const userErrors = updated.data?.orderUpdate?.userErrors?.flatMap((error) =>
    error.message ? [error.message] : [],
  )
  if (userErrors && userErrors.length > 0) {
    throw new Error(userErrors.join("; "))
  }
  if (!updated.data?.orderUpdate?.order?.id) {
    const message = updated.errors
      ?.map((error) => error.message)
      .filter(Boolean)
      .join("; ")
    throw new Error(message || "Shopify не сохранил дату доставки")
  }
  factSync.invalidate(shopifyOrderId)
}

function formatDottedDate(isoDate: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return null
  return `${match[3]}.${match[2]}.${match[1]}`
}

function formatSlashDate(isoDate: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return null
  return `${match[3]}/${match[2]}/${match[1].slice(2)}`
}

function replaceFirstDateLine(text: string, nextDate: string) {
  const lines = text.split("\n")
  const index = lines.findIndex((line) =>
    /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(line.trim()),
  )
  if (index === -1) return text
  lines[index] = nextDate
  return lines.join("\n")
}

async function shopifyGraphql<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<{ data?: T; errors?: Array<{ message?: string }> }> {
  const { host, accessToken } = getShopifyConfig()
  const response = await fetch(
    `https://${host}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    },
  )

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 200)
    throw new Error(
      `Shopify request failed (${response.status})${detail ? `: ${detail}` : ""}`,
    )
  }

  return (await response.json()) as {
    data?: T
    errors?: Array<{ message?: string }>
  }
}

export function formatShopifyAddress(
  address: ShopifyShippingAddress | null,
): string {
  if (!address) return ""

  const cityLine = [address.zip, address.city].filter(Boolean).join(" ")

  return [address.address1, address.address2, cityLine, address.country]
    .filter((part) => part && part.trim())
    .join(", ")
}
