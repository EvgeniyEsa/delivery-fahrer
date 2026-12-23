import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { describe, it } from "node:test"
import { Script } from "node:vm"

type Stop = { id: string; latitude: number | null; longitude: number | null }

function loadInsertKeptStops(): (ordered: Stop[], extra: Stop[]) => Stop[] {
  const source = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
  const start = source.indexOf("function insertKeptStops(")
  const end = source.indexOf("\nfunction withBakeryInvoices(")
  if (start < 0 || end < start) throw new Error("insertKeptStops block not found")
  const js = stripTypeScriptTypes(source.slice(start, end))
  const script = new Script(`${js}\nmodule.exports = { insertKeptStops }`, {
    filename: "insert-kept-stops.js",
  })
  const module = { exports: {} as { insertKeptStops?: (ordered: Stop[], extra: Stop[]) => Stop[] } }
  script.runInNewContext({ module, exports: module.exports, Math, Number })
  if (!module.exports.insertKeptStops) throw new Error("insertKeptStops was not exported from the slice")
  return module.exports.insertKeptStops
}

const insertKeptStops = loadInsertKeptStops()

type PlannedStop = Stop & { deliveredAt: string | null }

function loadOrderBySavedPlan(): (stops: PlannedStop[], stopIds: string[]) => PlannedStop[] {
  const source = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
  const start = source.indexOf("function orderBySavedPlan(")
  const end = source.indexOf("\nfunction withBakeryInvoices(")
  if (start < 0 || end < start) throw new Error("orderBySavedPlan block not found")
  const js = stripTypeScriptTypes(source.slice(start, end))
  const script = new Script(`${js}\nmodule.exports = { orderBySavedPlan }`, {
    filename: "order-by-saved-plan.js",
  })
  const module = {
    exports: {} as { orderBySavedPlan?: (stops: PlannedStop[], stopIds: string[]) => PlannedStop[] },
  }
  script.runInNewContext({ module, exports: module.exports, Math, Number })
  if (!module.exports.orderBySavedPlan) throw new Error("orderBySavedPlan was not exported from the slice")
  return module.exports.orderBySavedPlan
}

const orderBySavedPlan = loadOrderBySavedPlan()

function planned(id: string, longitude: number | null, deliveredAt: string | null = null): PlannedStop {
  return { id, latitude: longitude == null ? null : 50.8, longitude, deliveredAt }
}

function stop(id: string, longitude: number | null, latitude: number | null = 50.8): Stop {
  return { id, latitude, longitude }
}

function ids(stops: Stop[]) {
  return Array.prototype.map.call(stops, (item: Stop) => item.id).join(",")
}

describe("insertKeptStops", () => {
  const ordered = [stop("A", 6.2), stop("B", 6.3), stop("C", 6.4)]

  it("inserts a new stop between the pair with the shortest hook", () => {
    assert.equal(ids(insertKeptStops(ordered, [stop("N", 6.25)])), "A,N,B,C")
    assert.equal(ids(insertKeptStops(ordered, [stop("M", 6.35)])), "A,B,M,C")
  })

  it("keeps a stop without coordinates at the end", () => {
    assert.equal(ids(insertKeptStops(ordered, [stop("N", 6.25), stop("U", null, null)])), "A,N,B,C,U")
  })

  it("appends a located stop only when the route has no pair to split", () => {
    assert.equal(
      ids(insertKeptStops([stop("A", 6.2)], [stop("N", 6.25), stop("U", null, null)])),
      "A,N,U",
    )
  })

  it("places a second new stop against the route that already includes the first", () => {
    assert.equal(ids(insertKeptStops(ordered, [stop("N", 6.25), stop("M", 6.35)])), "A,N,B,M,C")
  })
})

describe("orderBySavedPlan", () => {
  const plan = ["pick:kockartz", "b2c-planned", "b2b-planned"]
  const stops = [
    planned("pick:kockartz", 6.1, "2026-12-19T03:47:53.101Z"),
    planned("b2c-planned", 6.2, "2026-12-19T03:59:39.823Z"),
    planned("b2b-planned", 6.4),
    planned("extra-b2c", 6.25),
    planned("extra-b2b", 6.35),
  ]

  it("keeps an extra B2C order on the route after delivery is confirmed", () => {
    const delivered = stops.map((stop) =>
      stop.id === "extra-b2c" ? { ...stop, deliveredAt: "2026-12-19T04:41:37.347Z" } : stop,
    )
    const route = orderBySavedPlan(delivered, plan)
    assert.equal(route.some((stop) => stop.id === "extra-b2c"), true)
    assert.equal(route.find((stop) => stop.id === "extra-b2c")?.deliveredAt, "2026-12-19T04:41:37.347Z")
  })

  it("keeps an extra B2B order on the route after delivery is confirmed", () => {
    const delivered = stops.map((stop) =>
      stop.id === "extra-b2b" ? { ...stop, deliveredAt: "2026-12-19T04:45:00.000Z" } : stop,
    )
    assert.equal(orderBySavedPlan(delivered, plan).some((stop) => stop.id === "extra-b2b"), true)
  })

  it("still shows the extra order after the driver opens the route again", () => {
    const delivered = stops.map((stop) =>
      stop.id === "extra-b2c" ? { ...stop, deliveredAt: "2026-12-19T04:41:37.347Z" } : stop,
    )
    const first = ids(orderBySavedPlan(delivered, plan))
    const second = ids(orderBySavedPlan(delivered, plan))
    assert.equal(first, second)
    assert.match(first, /extra-b2c/)
  })

  it("keeps a delivered stop that was already in the saved plan", () => {
    assert.equal(orderBySavedPlan(stops, plan).some((stop) => stop.id === "b2c-planned"), true)
  })

  it("keeps a bakery pickup that is already marked as collected", () => {
    assert.equal(orderBySavedPlan(stops, plan).some((stop) => stop.id === "pick:kockartz"), true)
  })

  it("does not put back a skipped extra order that the route builder already removed", () => {
    const withoutSkipped = stops.filter((stop) => stop.id !== "extra-b2c")
    assert.equal(orderBySavedPlan(withoutSkipped, plan).some((stop) => stop.id === "extra-b2c"), false)
  })

  it("keeps an extra order that has no delivery photo flag and no coordinates", () => {
    const extra = planned("extra-offline", null, "2026-12-19T04:41:37.347Z")
    const route = orderBySavedPlan([...stops, extra], plan)
    assert.equal(route.at(-1)?.id, "extra-offline")
  })

  it("keeps a delivered Nachbestellung that was not in the saved plan, with its delivery time", () => {
    const nachbestellung = planned("sub:evening-client:2026-12-19", 6.28, "2026-12-19T18:12:00.000Z")
    const route = orderBySavedPlan([...stops, nachbestellung], plan)
    const kept = route.find((stop) => stop.id === nachbestellung.id)
    assert.equal(kept?.deliveredAt, "2026-12-19T18:12:00.000Z")
  })
})
