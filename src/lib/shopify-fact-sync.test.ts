import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ShopifyOrderFacts } from "./shopify.ts"
import { FACT_FRESH_MS, FACT_FULL_SYNC_MS, FACT_SYNC_OVERLAP_MS, createFactSync, factNeedsDirectRead, type FactSnapshot } from "./shopify-fact-sync.ts"

const fact = (deliveryDate: string | null, extra: Partial<ShopifyOrderFacts> = {}): ShopifyOrderFacts => ({
  deliveryDate,
  comment: "",
  refunded: false,
  email: "",
  createdAt: "2026-10-01T08:00:00Z",
  ...extra,
})

function shop(initial: Record<string, ShopifyOrderFacts>, stored: FactSnapshot | null = null) {
  const orders = new Map(Object.entries(initial))
  const state = {
    now: 1_000_000_000,
    direct: [] as string[][],
    deltas: [] as number[],
    changed: [] as string[],
    deltaFails: false,
    directFails: false,
    saved: stored,
  }
  const sync = createFactSync({
    now: () => state.now,
    today: () => "2026-12-28",
    fetchByIds: async (ids) => {
      state.direct.push(ids)
      if (state.directFails) throw new Error("401")
      return new Map(ids.flatMap((id) => (orders.has(id) ? [[id, orders.get(id)!] as const] : [])))
    },
    fetchUpdatedSince: async (since) => {
      state.deltas.push(since)
      if (state.deltaFails) return null
      return new Map(state.changed.map((id) => [id, orders.get(id)!]))
    },
    load: async () => (state.saved ? { ...state.saved, facts: new Map(state.saved.facts) } : null),
    save: async (snapshot) => {
      state.saved = { ...snapshot, facts: new Map(snapshot.facts) }
    },
  })
  return { orders, state, sync }
}

describe("Shopify fact sync", () => {
  it("reads every order once and then only asks what changed", async () => {
    const { orders, state, sync } = shop({ "1": fact("2026-11-01"), "2": fact("2026-11-02") })
    await sync.get(["1", "2"])
    assert.deepEqual(state.direct, [["1", "2"]])
    await sync.get(["1", "2"])
    assert.equal(state.deltas.length, 0)
    const first = state.now
    state.now += FACT_FRESH_MS
    orders.set("1", fact("2026-11-01", { refunded: true }))
    state.changed = ["1"]
    const next = await sync.get(["1", "2"])
    assert.deepEqual(state.deltas, [first - FACT_SYNC_OVERLAP_MS])
    assert.equal(state.direct.length, 1)
    assert.equal(next.get("1")?.refunded, true)
    assert.equal(next.get("2")?.deliveryDate, "2026-11-02")
  })

  it("reuses the saved snapshot on a cold start and reads near delivery days directly", async () => {
    const stored = { syncedAt: 999_000_000, fullAt: 999_000_000, facts: new Map([["1", fact("2026-11-01")], ["2", fact("2026-12-28")]]) }
    const { state, sync } = shop({ "1": fact("2026-11-01"), "2": fact("2026-12-28", { comment: "neu" }), "3": fact("2026-12-29") }, stored)
    const facts = await sync.get(["1", "2", "3"])
    assert.deepEqual(state.direct, [["2", "3"]])
    assert.equal(facts.get("2")?.comment, "neu")
    assert.equal(facts.size, 3)
  })

  it("falls back to reading all requested orders when the change check fails", async () => {
    const { state, sync } = shop({ "1": fact("2026-11-01") })
    await sync.get(["1"])
    state.now += FACT_FRESH_MS
    state.deltaFails = true
    await sync.get(["1"])
    assert.deepEqual(state.direct, [["1"], ["1"]])
    state.now += FACT_FRESH_MS
    state.directFails = true
    await assert.rejects(sync.get(["1"]), /401/)
    state.directFails = false
    assert.equal((await sync.get(["1"])).size, 1)
  })

  it("shares one Shopify read between overlapping callers", async () => {
    const { state, sync } = shop({ "1": fact("2026-11-01") })
    const [a, b] = await Promise.all([sync.get(["1"]), sync.get(["1", "1", ""])])
    assert.equal(a.size, 1)
    assert.equal(b.size, 1)
    assert.equal(state.direct.length, 1)
    assert.equal((await sync.get([])).size, 0)
  })

  it("rereads an order after its delivery date changes and keeps a new email", async () => {
    const { orders, state, sync } = shop({ "1": fact("2026-11-01"), "2": fact("2026-11-02") })
    await sync.get(["1", "2"])
    orders.set("1", fact("2026-12-30"))
    sync.invalidate("1")
    assert.equal(state.saved?.facts.has("1"), false)
    assert.equal((await sync.get(["1", "2"])).get("1")?.deliveryDate, "2026-12-30")
    sync.patch("2", { email: "a@example.test" })
    assert.equal((await sync.get(["2"])).get("2")?.email, "a@example.test")
    assert.equal(state.saved?.facts.get("2")?.email, "a@example.test")
  })

  it("drops orders Shopify no longer has on the periodic full check", async () => {
    const { orders, state, sync } = shop({ "1": fact("2026-11-01"), "2": fact("2026-11-02") })
    await sync.get(["1", "2"])
    orders.delete("2")
    state.now += FACT_FULL_SYNC_MS
    await sync.get(["1", "2"])
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(state.saved?.facts.has("2"), false)
    assert.equal((await sync.get(["1", "2"])).has("2"), false)
  })

  it("treats recent, upcoming and undated new orders as needing a direct read", () => {
    assert.equal(factNeedsDirectRead(fact("2026-12-26"), "2026-12-28"), true)
    assert.equal(factNeedsDirectRead(fact("2026-12-25"), "2026-12-28"), false)
    assert.equal(factNeedsDirectRead(fact(null, { createdAt: "2026-12-20T00:00:00Z" }), "2026-12-28"), true)
    assert.equal(factNeedsDirectRead(fact(null), "2026-12-28"), false)
  })
})
