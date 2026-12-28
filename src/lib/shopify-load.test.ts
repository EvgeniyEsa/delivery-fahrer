import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { after, before, describe, it } from "node:test"

import { chunks, mapLimited, sharedState } from "./shared-load.ts"
import { getShopifyOrderFacts, getShopifyOrderItems } from "./shopify.ts"

const original = globalThis.fetch
const queries: Array<{ query: string; variables: Record<string, unknown> }> = []
let active = 0
let peak = 0
let rejectLarge = false

describe("Shopify order loading", () => {
  before(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    process.env.SHOPIFY_SHOP_DOMAIN = "shop.test"
    process.env.SHOPIFY_ACCESS_TOKEN = "token"
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> }
      queries.push(body)
      active++
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active--
      const ids = [...String(body.variables.query).matchAll(/id:(\d+)/g)].map((match) => match[1]!)
      if (rejectLarge && ids.length > 20) return Response.json({ errors: [{ message: "Query cost exceeds the single query max cost limit" }] })
      const nodes = ids.map((id) => ({
        legacyResourceId: id,
        createdAt: "2026-01-01T00:00:00Z",
        customAttributes: [{ key: "Liefertermin", value: "02/01/26" }],
        lineItems: { nodes: [{ name: "Brötchen", quantity: 2, sku: "B1" }] },
      }))
      return Response.json({ data: { orders: { nodes, pageInfo: { hasNextPage: false, endCursor: null } } } })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = original
  })

  it("loads order facts in large parallel batches", async () => {
    const ids = Array.from({ length: 250 }, (_, index) => String(index + 1))
    const facts = await getShopifyOrderFacts(ids)
    assert.equal(facts.size, 250)
    assert.equal(facts.get("1")?.deliveryDate, "2026-01-02")
    assert.equal(queries.length, 3)
    assert.ok(peak > 1)
  })

  it("splits a batch when Shopify says it costs too much", async () => {
    rejectLarge = true
    const ids = Array.from({ length: 40 }, (_, index) => String(index + 1000))
    assert.equal((await getShopifyOrderFacts(ids)).size, 40)
    rejectLarge = false
  })

  it("keeps today's goods cached while yesterday's goods load", async () => {
    queries.length = 0
    await getShopifyOrderItems(["11", "12"])
    await getShopifyOrderItems(["21"])
    const again = await getShopifyOrderItems(["11", "12"])
    assert.equal(again.get("11")?.[0]?.quantity, 2)
    assert.equal(queries.length, 2)
    await Promise.all([getShopifyOrderItems(["31"]), getShopifyOrderItems(["31"])])
    assert.equal(queries.length, 3)
    assert.equal((await getShopifyOrderItems([])).size, 0)
  })

  it("shares caches across server bundles and limits parallel work", async () => {
    assert.equal(sharedState("test", () => ({ n: 1 })), sharedState("test", () => ({ n: 2 })))
    assert.deepEqual(chunks([1, 2, 3], 2), [[1, 2], [3]])
    assert.deepEqual(await mapLimited([1, 2, 3], 2, async (n) => n * 2), [2, 4, 6])
    await assert.rejects(mapLimited([1], 2, async () => { throw new Error("x") }), /x/)
    const orders = readFileSync(new URL("./orders.ts", import.meta.url), "utf8")
    assert.match(orders, /sharedState\("stored-orders"/)
  })
})
