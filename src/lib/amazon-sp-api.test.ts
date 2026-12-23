import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { fillMissingOrderItems, getLwaAccessToken, getOrders, parseItemsCache, refreshMissingOrderItems } from "./amazon-sp-api.ts"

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

  it("keeps the Shopify order page and shows the Amazon list on its own page", () => {
    const shopify = readFileSync(new URL("../app/(dashboard)/orders/page.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/amazon/orders/page.tsx", import.meta.url), "utf8")
    const table = readFileSync(new URL("../components/amazon-order-table.tsx", import.meta.url), "utf8")
    assert.match(shopify, /StoredOrdersCard/)
    assert.equal(shopify.includes("getOrders"), false)
    const sidebar = readFileSync(new URL("../components/app-sidebar.tsx", import.meta.url), "utf8")
    assert.match(page, /loadAmazonSpOrders/)
    assert.match(page, /loadOrderItems/)
    assert.match(page, /AmazonItemsFill/)
    assert.match(page, /AmazonOrderTable/)
    assert.match(table, /formatAmazonOrderItems\(items\[order\.orderId\]\)/)
    assert.match(table, /summary-zebra/)
    assert.match(table, /Всего/)
    assert.match(page, /2010/)
    assert.match(sidebar, /title: "Amazon Заказы"/)
    assert.match(sidebar, /href: "\/amazon\/orders"/)
  })
})
