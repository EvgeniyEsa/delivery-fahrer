import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { chosenRouteDay, ordersOnRouteDay, routeDayCounts } from "./route-day-load.ts"

const page = readFileSync(new URL("../app/(dashboard)/routes/page.tsx", import.meta.url), "utf8")
const planner = readFileSync(new URL("../components/delivery-planner.tsx", import.meta.url), "utf8")

const orders = [
  { id: "sat-b2c", deliveryDate: "2026-12-19", source: "subscription" },
  { id: "tue-shop", deliveryDate: "2026-12-22", source: "shopify" },
  { id: "tue-b2c", deliveryDate: "2026-12-22", source: "subscription" },
  { id: "tue-b2b", deliveryDate: "2026-12-22", source: "subscription" },
  { id: "tue-mail", deliveryDate: "2026-12-22", source: "shopify" },
  { id: "tue-pick", deliveryDate: "2026-12-22", source: "pickup" },
  { id: "jan-b2c", deliveryDate: "2027-01-09", source: "subscription" },
  { id: "no-date", deliveryDate: null, source: "shopify" },
]

describe("routes page loads one delivery day", () => {
  it("counts only route stops and keeps every delivery day in the list", () => {
    assert.deepEqual(routeDayCounts(orders, new Set(["tue-mail"])), [
      ["2026-12-19", 1],
      ["2026-12-22", 3],
      ["2027-01-09", 1],
      ["", 1],
    ])
  })

  it("opens the requested day and otherwise the next day from today", () => {
    const days = ["2026-12-19", "2026-12-22", "2027-01-09"]
    assert.equal(chosenRouteDay(days, "2026-12-22", "2026-12-22"), "2026-12-22")
    assert.equal(chosenRouteDay(days, "", "2026-12-22"), "2026-12-22")
    assert.equal(chosenRouteDay(days, "2026-12-01", "2026-12-22"), "2026-12-22")
  })

  it("keeps Wednesday the 23rd when that day is in the list", () => {
    const days = ["2026-12-22", "2026-12-23", "2026-12-24"]
    assert.equal(chosenRouteDay(days, "2026-12-23", "2026-12-22"), "2026-12-23")
    assert.equal(chosenRouteDay(days, "2026-12-24", "2026-12-22"), "2026-12-24")
    assert.deepEqual(
      ordersOnRouteDay(
        [
          { id: "tue", deliveryDate: "2026-12-22" },
          { id: "wed", deliveryDate: "2026-12-23" },
        ],
        "2026-12-23",
      ).map((order) => order.id),
      ["wed"],
    )
  })

  it("sends only the open day, including B2B, B2C, a skipped reopen, and a saved plan stop", () => {
    const day = ordersOnRouteDay(orders, "2026-12-22")
    assert.deepEqual(
      day.map((order) => order.id),
      ["tue-shop", "tue-b2c", "tue-b2b", "tue-mail", "tue-pick"],
    )
    assert.equal(day.some((order) => order.id === "jan-b2c"), false)
    assert.equal(day.some((order) => order.id === "sat-b2c"), false)
  })

  it("keeps an empty day empty after a reopen or an offline reload", () => {
    assert.deepEqual(ordersOnRouteDay(orders, "2026-12-24"), [])
    assert.equal(chosenRouteDay(["2026-12-22"], "2026-12-24", "2026-12-22"), "2026-12-22")
  })

  it("checks the office session before loading the planner and opens another day from the server", () => {
    const body = page.slice(page.indexOf("async function PlannerSection"))
    assert.match(body, /requireOfficeSession/)
    assert.equal(body.indexOf("requireOfficeSession") < body.indexOf("listPlannableOrders"), true)
    assert.match(page, /ordersOnRouteDay/)
    assert.match(page, /routeDayCounts/)
    assert.match(planner, /\/routes\?day=/)
  })

  it("switches the open day when Wednesday is chosen and does not stay on today", () => {
    const choose = planner.slice(planner.indexOf("function chooseDay"), planner.indexOf("function toggle"))
    assert.match(choose, /setDay\(nextDay\)/)
    assert.match(choose, /router\.push\(`\/routes\?day=/)
    assert.equal(choose.indexOf("setDay(nextDay)") < choose.indexOf("router.push"), true)
    assert.match(page, /key=\{openDay\}/)
    assert.match(planner, /initialDay/)
    assert.match(planner, /setDay\(initialDay\)|setDay\(openingDay\)/)
  })
})
