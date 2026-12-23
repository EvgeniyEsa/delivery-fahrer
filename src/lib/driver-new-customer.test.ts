import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { customerVisitCount, isNewCustomer, type CustomerVisit } from "./customer-order-mark.ts"
import { driverPhrase } from "./driver-phrases.ts"

const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const stops = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/delivery-proof-camera.tsx", import.meta.url), "utf8")
const bakery = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

const first: CustomerVisit = {
  id: "shop-1",
  name: "Neue Kundin",
  address: "Markt 1, 52062 Aachen",
  day: "2026-12-23",
}

describe("new customer mark instead of the first-order digit", () => {
  it("treats the first delivery as a new customer and later visits as known", () => {
    assert.equal(isNewCustomer(1), true)
    assert.equal(isNewCustomer(2), false)
    assert.equal(isNewCustomer(3), false)
    assert.equal(isNewCustomer(0), false)
    assert.equal(customerVisitCount([first], first, "2026-12-23"), 1)
    assert.equal(isNewCustomer(customerVisitCount([first], first, "2026-12-23")), true)
  })

  it("removes the digit badge from the customer card", () => {
    const summary = list.slice(list.indexOf("<summary"), list.indexOf("</summary>"))
    assert.doesNotMatch(summary, /data-order-mark/)
    assert.doesNotMatch(summary, /stop\.orderMark/)
    assert.doesNotMatch(list, /data-order-mark/)
    assert.match(stops, /newCustomer/)
    assert.match(stops, /isNewCustomer/)
  })

  it("shows a noticeable new-customer mark and reminds the driver about the bag and the photo", () => {
    assert.match(list, /data-new-customer/)
    assert.match(list, /stop\.newCustomer/)
    assert.match(list, /newCustomer/)
    assert.match(list, /newCustomerHint/)
    assert.equal(driverPhrase("ru", "newCustomer"), "Новый клиент")
    assert.equal(driverPhrase("de", "newCustomer"), "Neuer Kunde")
    assert.match(driverPhrase("ru", "newCustomerHint"), /сумк/)
    assert.match(driverPhrase("ru", "newCustomerHint"), /сфотограф/)
    assert.match(driverPhrase("de", "newCustomerHint"), /Tasche/)
    assert.match(driverPhrase("de", "newCustomerHint"), /Foto/)
  })

  it("keeps the new-customer mark after a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    const later: CustomerVisit = { ...first, id: "shop-2", day: "2026-12-24" }
    assert.equal(isNewCustomer(customerVisitCount([first, later], later, "2026-12-24")), false)
    const b2b: CustomerVisit = {
      id: "sub:esser:2026-12-23",
      name: "Esser",
      address: "Erfstraße 61, 52249 Eschweiler",
      day: "2026-12-23",
    }
    assert.equal(isNewCustomer(customerVisitCount([b2b], b2b, "2026-12-23")), true)
    assert.match(list, /data-pickup/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(list, /DeliveryProofCamera/)
    assert.match(camera, /data-delivery-proof/)
    assert.match(bakery, /invoice/)
    assert.match(tour, /offline/)
    assert.match(stops, /skippedIds/)
    assert.doesNotMatch(list, /b2b.*data-new-customer|data-new-customer.*b2b/i)
  })

  it("loads the new-customer mark with the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v38/)
  })
})
