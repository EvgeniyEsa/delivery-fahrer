import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  customerOrderMark,
  customerVisitCount,
  sameCustomer,
  type CustomerVisit,
} from "./customer-order-mark.ts"

const ostlender: CustomerVisit = {
  id: "6247",
  name: "Christian Ostlender",
  address: "Propst-Grüber-Straße 11, 52223 Stolberg, Germany",
  day: "2026-12-13",
}

const visits: CustomerVisit[] = [
  ostlender,
  {
    id: "6272",
    name: "Christian Ostländer",
    address: "Propst-Grüber-Straße 11, 52223 Stolberg",
    day: "2026-12-20",
  },
  {
    id: "other",
    name: "Christian Ostlender",
    address: "Andere Straße 1, 52223 Stolberg",
    day: "2026-12-10",
  },
]

describe("customer order mark", () => {
  it("treats a misspelled name as the same client when the address matches", () => {
    assert.equal(
      sameCustomer(
        { name: "Christian Ostlender", address: "Propst-Grüber-Straße 11, 52223 Stolberg, Germany" },
        { name: "Christian Ostländer", address: "Propst-Grüber-Straße 11" },
      ),
      true,
    )
  })

  it("does not merge the same name at a different address", () => {
    assert.equal(
      sameCustomer(
        { name: "Christian Ostlender", address: "Propst-Grüber-Straße 11" },
        { name: "Christian Ostlender", address: "Andere Straße 1" },
      ),
      false,
    )
  })

  it("counts the first, second and third delivery and hides the mark after that", () => {
    assert.equal(customerVisitCount(visits, ostlender, "2026-12-13"), 1)
    assert.equal(customerOrderMark(1), 1)
    assert.equal(customerVisitCount(visits, visits[1]!, "2026-12-20"), 2)
    assert.equal(customerOrderMark(2), 2)
    const third = [
      ...visits,
      { id: "6300", name: "Christian Ostlender", address: "Propst-Grüber-Straße 11", day: "2026-12-27" },
    ]
    assert.equal(customerVisitCount(third, third[3]!, "2026-12-27"), 3)
    assert.equal(customerOrderMark(3), 3)
    const fourth = [
      ...third,
      { id: "6310", name: "Christian Ostländer", address: "Propst-Grüber-Straße 11", day: "2027-01-03" },
    ]
    assert.equal(customerVisitCount(fourth, fourth[4]!, "2027-01-03"), 4)
    assert.equal(customerOrderMark(4), null)
    assert.equal(customerOrderMark(0), null)
  })

  it("does not count a later order or a cancelled visit", () => {
    assert.equal(customerVisitCount(visits, ostlender, "2026-12-13"), 1)
    const cancelled = visits.map((visit) => (visit.id === "6247" ? { ...visit, cancelled: true } : visit))
    assert.equal(customerVisitCount(cancelled, cancelled[1]!, "2026-12-20"), 1)
  })

  it("counts a B2B subscription and a B2C shop order on the same address together", () => {
    const mixed: CustomerVisit[] = [
      { id: "sub:esser:2026-12-12", name: "Esser", address: "Erfstraße 61, 52249 Eschweiler", day: "2026-12-12" },
      { id: "shop-1", name: "Familie Esser", address: "Erfstraße 61", day: "2026-12-19" },
    ]
    assert.equal(customerVisitCount(mixed, mixed[1]!, "2026-12-19"), 2)
    assert.equal(customerOrderMark(2), 2)
  })

  it("puts the new-customer mark between the customer name and the card arrow", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const stops = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
    const summary = list.slice(list.indexOf("<summary"), list.indexOf("</summary>"))
    const nameAt = summary.indexOf("{stop.customer}")
    const markAt = summary.indexOf("data-new-customer")
    const arrowAt = summary.indexOf("ChevronDown")
    assert.equal(nameAt > 0, true)
    assert.equal(markAt > nameAt, true)
    assert.equal(arrowAt > markAt, true)
    assert.match(summary, /stop\.newCustomer/)
    assert.match(stops, /isNewCustomer/)
    assert.match(stops, /newCustomer/)
    assert.doesNotMatch(summary, /data-order-mark/)
    assert.doesNotMatch(summary, /ChevronDown[\s\S]*data-new-customer/)
  })

  it("keeps bakery pickup, a skipped stop and a reopened card on the same driver list", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const stops = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
    assert.match(list, /data-pickup/)
    assert.match(list, /delivered \?/)
    assert.match(stops, /skippedIds/)
    assert.match(stops, /readCancelledOrders/)
    assert.equal(customerVisitCount([], { id: "x", name: "A", address: "", day: "2026-12-20" }, "2026-12-20"), 1)
  })
})
