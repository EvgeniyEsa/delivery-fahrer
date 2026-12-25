import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  AMAZON_ORDERS_CACHE_MS,
  fillMissingOrderItems,
  getLwaAccessToken,
  getOrders,
  readSavedAmazonOrders,
  parseItemsCache,
  parseOrderCacheFile,
  refreshMissingOrderItems,
  type AmazonOrderCache,
} from "./amazon-sp-api.ts"
import { AMAZON_ORDERS_CACHE_NOTE } from "./amazon-sp-order-view.ts"

const now = Date.parse("2026-12-18T17:00:00.000Z")
const env = {
  AMAZON_CLIENT_ID: "client-id-value",
  AMAZON_CLIENT_SECRET: "client-secret-value",
  AMAZON_REFRESH_TOKEN: "Atzr|refresh-token-value",
  AMAZON_SP_API_ENDPOINT: "https://sellingpartnerapi-eu.amazon.com",
  AMAZON_MARKETPLACE_ID: "A1PA6795UKMFR9",
}

describe("amazon sp-api orders", () => {
  it("asks Login with Amazon for an access token and does not repeat secrets in an error", async () => {
    const calls: { url: string; body: string }[] = []
    await assert.rejects(
      () =>
        getLwaAccessToken(env, async (url, init) => {
          calls.push({ url: String(url), body: String(init?.body ?? "") })
          return new Response(JSON.stringify({ error_description: `bad ${env.AMAZON_CLIENT_SECRET}` }), { status: 400 })
        }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.equal(error.message.includes(env.AMAZON_CLIENT_SECRET), false)
        assert.equal(error.message.includes("Atzr|refresh-token-value"), false)
        return true
      },
    )
    assert.equal(calls[0]?.url, "https://api.amazon.com/auth/o2/token")
    const body = new URLSearchParams(calls[0]?.body)
    assert.equal(body.get("grant_type"), "refresh_token")
    assert.equal(body.get("client_id"), env.AMAZON_CLIENT_ID)
  })

  it("refuses to call Amazon when a key is missing", async () => {
    const result = await getOrders({ ...env, AMAZON_REFRESH_TOKEN: "" }, now, async () => {
      throw new Error("network")
    })
    assert.deepEqual(result, { ok: false, error: "Нет ключей Amazon." })
  })

  it("loads every German order since 2010 and follows NextToken", async () => {
    const calls: string[] = []
    const result = await getOrders(env, now, async (url, init) => {
      const address = String(url)
      calls.push(address)
      if (address.startsWith("https://api.amazon.com/auth/o2/token")) {
        assert.equal(init?.method, "POST")
        return Response.json({ access_token: "access-token-value" })
      }
      const header = new Headers(init?.headers).get("x-amz-access-token")
      assert.equal(header, "access-token-value")
      const parsed = new URL(address)
      assert.equal(parsed.pathname, "/orders/v0/orders")
      if (calls.filter((item) => item.includes("/orders/v0/orders")).length === 1) {
        assert.equal(parsed.searchParams.get("MarketplaceIds"), "A1PA6795UKMFR9")
        assert.equal(parsed.searchParams.get("CreatedAfter"), "2010-01-01T00:00:00Z")
        assert.equal(parsed.searchParams.get("NextToken"), null)
        return Response.json({
          payload: {
            NextToken: "page-2",
            Orders: [
              {
                AmazonOrderId: "305-1",
                PurchaseDate: "2026-12-01T10:00:00Z",
                OrderStatus: "Shipped",
                OrderTotal: { CurrencyCode: "EUR", Amount: "18.40" },
              },
            ],
          },
        })
      }
      assert.equal(parsed.searchParams.get("NextToken"), "page-2")
      assert.equal(parsed.searchParams.get("CreatedAfter"), null)
      return Response.json({
        payload: {
          Orders: [
            {
              AmazonOrderId: "305-2",
              PurchaseDate: "2019-04-02T10:00:00Z",
              OrderStatus: "Shipped",
              OrderTotal: { CurrencyCode: "EUR", Amount: "9.00" },
            },
          ],
        },
      })
    })

    assert.equal(calls.length, 3)
    assert.deepEqual(result, {
      ok: true,
      complete: true,
      orders: [
        {
          orderId: "305-1",
          date: "2026-12-01T10:00:00Z",
          status: "Shipped",
          amount: "18.40",
          currency: "EUR",
        },
        {
          orderId: "305-2",
          date: "2019-04-02T10:00:00Z",
          status: "Shipped",
          amount: "9.00",
          currency: "EUR",
        },
      ],
    })
  })

  it("keeps Amazon order requests on page load and reuses a cache younger than 15 minutes", () => {
    const api = readFileSync(new URL("./amazon-sp-api.ts", import.meta.url), "utf8")
    const profit = readFileSync(new URL("./printen-profit.ts", import.meta.url), "utf8")
    const view = readFileSync(new URL("../components/printen-profit.tsx", import.meta.url), "utf8")
    assert.equal(AMAZON_ORDERS_CACHE_MS, 15 * 60 * 1000)
    assert.match(api, /amazon-sp-orders\.json/)
    assert.match(api, /writeDataText\(ORDERS_OBJECT/)
    assert.match(api, /readStoredText\(ORDERS_OBJECT\)/)
    assert.match(api, /fromCache: true/)
    assert.match(profit, /loadAmazonSpOrders/)
    assert.match(profit, /ordersFromCache/)
    assert.match(view, /AMAZON_ORDERS_CACHE_NOTE/)
    assert.equal(AMAZON_ORDERS_CACHE_NOTE, "Данные из кеша. Amazon ограничил частоту запросов.")
  })

  it("reads a saved order cache and ignores an empty file", () => {
    const saved = parseOrderCacheFile({
      savedAt: now,
      complete: true,
      orders: [{ orderId: "305-1", date: "2026-12-01T10:00:00Z", status: "Shipped", amount: "18.40", currency: "EUR" }],
    })
    assert.equal(saved?.orders.length, 1)
    assert.equal(saved?.orders[0]?.amount, "18.40")
    assert.equal(parseOrderCacheFile({ savedAt: now, orders: [] }), null)
    assert.equal(parseOrderCacheFile({ orders: [{ orderId: "305-1" }] }), null)
  })

  it("returns the saved orders when Amazon rate-limits the live request", async () => {
    const saved: AmazonOrderCache = {
      savedAt: now - AMAZON_ORDERS_CACHE_MS - 1,
      complete: true,
      orders: [{ orderId: "305-1", date: "2026-12-01T10:00:00Z", status: "Shipped", amount: "18.40", currency: "EUR" }],
    }
    let writes = 0
    let orderCalls = 0
    const started = Date.now()
    const result = await getOrders(
      env,
      now,
      async (url) => {
        if (String(url).includes("/auth/o2/token")) return Response.json({ access_token: "access-token-value" })
        orderCalls += 1
        return Response.json({ errors: [{ code: "QuotaExceeded", message: "You exceeded your quota for the requested resource." }] }, { status: 429 })
      },
      {
        read: async () => saved,
        write: async () => {
          writes += 1
        },
      },
    )
    assert.equal(result.ok, true)
    if (result.ok) {
      assert.equal(result.fromCache, true)
      assert.equal(result.orders.length, 1)
      assert.equal(result.orders[0]?.orderId, "305-1")
    }
    assert.equal(writes, 0)
    assert.equal(orderCalls, 1)
    assert.equal(Date.now() - started < 1500, true)
  })

  it("returns the saved orders without calling Amazon", async () => {
    const result = await readSavedAmazonOrders({
      read: async () => ({
        savedAt: now - AMAZON_ORDERS_CACHE_MS - 1,
        complete: true,
        orders: [{ orderId: "305-8", date: "2026-12-01T10:00:00Z", status: "Shipped", amount: "18.40", currency: "EUR" }],
      }),
      write: async () => {
        throw new Error("cache write should stay unused")
      },
    })
    assert.equal(result.ok, true)
    if (result.ok) {
      assert.equal(result.fromCache, true)
      assert.equal(result.orders[0]?.orderId, "305-8")
    }
  })

  it("does not call Amazon while the saved cache is still fresh", async () => {
    let calls = 0
    const result = await getOrders(
      env,
      now,
      async () => {
        calls += 1
        throw new Error("Amazon should stay unused")
      },
      {
        read: async () => ({
          savedAt: now - 60_000,
          complete: true,
          orders: [{ orderId: "305-9", date: "2026-11-02T10:00:00Z", status: "Shipped", amount: "11.00", currency: "EUR" }],
        }),
        write: async () => {},
      },
    )
    assert.equal(calls, 0)
    assert.equal(result.ok, true)
    if (result.ok) {
      assert.equal(result.fromCache, undefined)
      assert.equal(result.orders[0]?.orderId, "305-9")
    }
  })

  it("saves orders after a successful Amazon read and keeps the previous cache when the write is skipped", async () => {
    const written: AmazonOrderCache[] = []
    const result = await getOrders(
      env,
      now,
      async (url) => {
        if (String(url).includes("/auth/o2/token")) return Response.json({ access_token: "access-token-value" })
        return Response.json({
          payload: {
            Orders: [
              {
                AmazonOrderId: "305-3",
                PurchaseDate: "2026-12-10T10:00:00Z",
                OrderStatus: "Shipped",
                OrderTotal: { CurrencyCode: "EUR", Amount: "21.00" },
              },
            ],
          },
        })
      },
      {
        read: async () => null,
        write: async (cache) => {
          written.push(cache)
        },
      },
    )
    assert.equal(result.ok, true)
    if (result.ok) assert.equal(result.fromCache, undefined)
    assert.equal(written.length, 1)
    assert.equal(written[0]?.orders[0]?.orderId, "305-3")
    assert.equal(written[0]?.savedAt, now)
  })

  it("still reports the Amazon limit when there is no saved cache", async () => {
    const result = await getOrders(
      env,
      now,
      async (url) => {
        if (String(url).includes("/auth/o2/token")) return Response.json({ access_token: "access-token-value" })
        return new Response("{}", { status: 429 })
      },
      {
        read: async () => null,
        write: async () => {},
      },
    )
    assert.equal(result.ok, false)
    if (!result.ok) assert.equal(result.error, "Amazon ограничил частоту запросов")
  })

  it("hides the access token when the orders call fails", async () => {
    const result = await getOrders(env, now, async (url) => {
      if (String(url).includes("/auth/o2/token")) return Response.json({ access_token: "access-token-value" })
      return Response.json({ errors: [{ message: "denied access-token-value" }] }, { status: 403 })
    })
    assert.equal(result.ok, false)
    if (!result.ok) assert.equal(result.error.includes("access-token-value"), false)
  })

  it("reads product titles when the cache object has an items field", () => {
    const orderId = "028-6976263-1160321"
    const wrapped = parseItemsCache({
      items: {
        [orderId]: [{ title: "Laugenbrezel", quantity: 2, asin: "B001" }],
      },
    })
    assert.equal(wrapped[orderId]?.[0]?.title, "Laugenbrezel")
    assert.equal(wrapped[orderId]?.[0]?.quantity, 2)

    const alongside = parseItemsCache({
      items: [{ title: "not-a-map" }],
      [orderId]: [{ title: "Butterbrezel", quantity: 1, asin: "B002" }],
    })
    assert.equal(alongside[orderId]?.[0]?.title, "Butterbrezel")

    const nested = parseItemsCache({
      [orderId]: { items: [{ Title: "Sesambrezel", QuantityOrdered: 3, ASIN: "B003" }] },
    })
    assert.equal(nested[orderId]?.[0]?.title, "Sesambrezel")
    assert.equal(nested[orderId]?.[0]?.quantity, 3)
  })

  it("loads missing order items in the given order and keeps every line", async () => {
    const seen: string[] = []
    const result = await refreshMissingOrderItems(
      ["newer", "older"],
      env,
      async (url) => {
        const address = String(url)
        if (address.includes("/auth/o2/token")) return Response.json({ access_token: "access-token-value" })
        seen.push(address)
        const orderId = address.includes("newer") ? "newer" : "older"
        return Response.json({
          payload: {
            OrderItems: [
              { Title: `${orderId} a`, QuantityOrdered: 1, ASIN: "B001" },
              { Title: `${orderId} b`, QuantityOrdered: 2, ASIN: "B002" },
            ],
          },
        })
      },
      {},
      0,
    )
    assert.equal(seen[0]?.includes("/orders/newer/orderItems"), true)
    assert.equal(seen[1]?.includes("/orders/older/orderItems"), true)
    assert.equal(result.fetched, 2)
    assert.equal(result.cached, 2)
  })

  it("fills only the next missing titles and leaves the rest for the following pass", async () => {
    const seen: string[] = []
    const result = await fillMissingOrderItems(
      ["first", "second", "third"],
      2,
      env,
      async (url) => {
        const address = String(url)
        if (address.includes("/auth/o2/token")) return Response.json({ access_token: "access-token-value" })
        seen.push(address)
        const orderId = address.includes("first") ? "first" : "second"
        return Response.json({
          payload: { OrderItems: [{ Title: `${orderId} printen`, QuantityOrdered: 1, ASIN: "B001" }] },
        })
      },
      {},
      0,
    )
    assert.equal(seen.length, 2)
    assert.equal(seen[0]?.includes("/orders/first/orderItems"), true)
    assert.equal(seen[1]?.includes("/orders/second/orderItems"), true)
    assert.equal(result.remaining, 1)
    assert.equal(result.items.first?.[0]?.title, "first printen")
    assert.equal(result.items.third, undefined)
  })

  it("keeps the Shopify order page and the Amazon list off the office sidebar", () => {
    const shopify = readFileSync(new URL("../app/(dashboard)/orders/page.tsx", import.meta.url), "utf8")
    const ledger = readFileSync(new URL("../components/amazon-order-ledger.tsx", import.meta.url), "utf8")
    const table = readFileSync(new URL("../components/amazon-order-table.tsx", import.meta.url), "utf8")
    assert.match(shopify, /StoredOrdersCard/)
    assert.equal(shopify.includes("getOrders"), false)
    const sidebar = readFileSync(new URL("../components/app-sidebar.tsx", import.meta.url), "utf8")
    assert.match(ledger, /loadAmazonSpOrders/)
    assert.match(ledger, /loadOrderItems/)
    assert.match(ledger, /AmazonItemsFill/)
    assert.match(ledger, /AmazonOrderTable/)
    assert.match(table, /formatAmazonOrderItems\(items\[order\.orderId\]\)/)
    assert.match(table, /summary-zebra/)
    assert.match(table, /Всего/)
    assert.equal(sidebar.includes('title: "Amazon Заказы"'), false)
    assert.equal(sidebar.includes('href: "/amazon/orders"'), false)
  })
})
