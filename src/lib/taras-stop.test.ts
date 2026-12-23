import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { stopReadyForGo } from "./bakery-pickup.ts"
import { customerStopButton } from "./driver-action.ts"
import {
  TARAS_ADDRESS,
  TARAS_LATITUDE,
  TARAS_LONGITUDE,
  TARAS_NAME,
  tarasDriverStop,
  tarasStopId,
  withTarasStop,
} from "./taras-stop.ts"

const day = "2026-12-21"

describe("Taras Bulba stop before home", () => {
  it("builds a normal customer card with the Brand address", () => {
    const stop = tarasDriverStop(day, null)
    assert.equal(stop.id, "taras:2026-12-21")
    assert.equal(tarasStopId(day), "taras:2026-12-21")
    assert.equal(stop.customer, "Тарас Бульба")
    assert.equal(TARAS_NAME, "Тарас Бульба")
    assert.equal(stop.address, "Ellerhofweg 15, 52078 Aachen")
    assert.equal(TARAS_ADDRESS, "Ellerhofweg 15, 52078 Aachen")
    assert.equal(stop.latitude, TARAS_LATITUDE)
    assert.equal(stop.longitude, TARAS_LONGITUDE)
    assert.equal(stop.canComplete, false)
    assert.equal(stop.deliveredAt, null)
    assert.equal(stop.items.length, 0)
    assert.equal(stop.customer.includes("Гульба"), false)
    assert.equal(stop.id.includes("gulba"), false)
  })

  it("always puts Taras after the other customers and before postal rows", () => {
    const stops = withTarasStop(
      [
        { id: "pick:moss", postal: false },
        { id: "b2c-philips", postal: false },
        { id: "sub:b2b:2026-12-21", postal: false },
        { id: "mail-1", postal: true },
      ],
      day,
      null,
    )
    assert.deepEqual(
      stops.map((stop) => stop.id),
      ["pick:moss", "b2c-philips", "sub:b2b:2026-12-21", "taras:2026-12-21", "mail-1"],
    )
  })

  it("keeps Taras on the list when the driver reopens the page, including after a missed earlier stop", () => {
    const first = withTarasStop([{ id: "b2c-missed", postal: false }], day, null)
    const again = withTarasStop(first, day, null)
    assert.equal(again.filter((stop) => stop.id === "taras:2026-12-21").length, 1)
    assert.equal(again.at(-1)?.id, "taras:2026-12-21")
    assert.equal(again.find((stop) => stop.id === "b2c-missed")?.id, "b2c-missed")
  })

  it("keeps the delivery time after Bestätigen, including offline and a second open", () => {
    const marked = tarasDriverStop(day, "2026-12-21T05:40:00.000Z")
    assert.equal(marked.deliveredAt, "2026-12-21T05:40:00.000Z")
    assert.equal(marked.status, "delivered")
    const route = withTarasStop([{ id: "b2b-done", postal: false }], day, marked.deliveredAt)
    assert.equal(route.at(-1)?.deliveredAt, "2026-12-21T05:40:00.000Z")
  })

  it("lets Go and Bestätigen open even when no gingerbread is on the card", () => {
    const ready = stopReadyForGo([], [], [], [])
    assert.equal(ready, true)
    assert.equal(
      customerStopButton({ driving: false, collected: ready, photographed: false, meters: 80 }),
      "go",
    )
    assert.equal(
      customerStopButton({ driving: true, collected: ready, photographed: false, meters: 10 }),
      "confirm",
    )
  })

  it("wires the stop into the driver route after the saved or road order", () => {
    const stops = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    assert.match(stops, /withTarasStop/)
    assert.match(stops, /tarasStopId/)
    assert.equal(stops.indexOf("orderBySavedPlan(driving") < stops.indexOf("withTarasStop(route"), true)
    assert.equal(stops.indexOf("arrangeDriverRoute(driving") < stops.indexOf("withTarasStop(route"), true)
    assert.match(list, /CustomerStopActions/)
    assert.match(list, /HomeLeg home=\{home\} place=\{listed\.length \+ 1\}/)
    assert.match(list, /routeStops\.map/)
  })
})
