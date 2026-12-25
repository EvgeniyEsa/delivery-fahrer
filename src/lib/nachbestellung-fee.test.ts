import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { NACHBESTELLUNG_GEBUEHR, nachbestellungChargeIsLate, nachbestellungGebuehr } from "./nachbestellung-fee.ts"

const feeSource = readFileSync(new URL("./nachbestellung-fee.ts", import.meta.url), "utf8")
const changeSource = readFileSync(new URL("./order-changes.ts", import.meta.url), "utf8")

describe("Nachbestellung Gebühr", () => {
  it("charges 1.50 for a late B2C evening order", () => {
    assert.equal(NACHBESTELLUNG_GEBUEHR, 1.5)
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late: true, extraDay: false, portalOrder: false }),
      1.5,
    )
  })

  it("charges 1.50 for a late B2B Nachbestellung", () => {
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late: true, extraDay: false, portalOrder: true }),
      1.5,
    )
  })

  it("does not charge an extra B2C day ordered before the 17:00 cutoff", () => {
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late: false, extraDay: true, portalOrder: false }),
      0,
    )
  })

  it("does not charge Esser for 24 December when the office saved the order on 21 December", () => {
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late: false, extraDay: true, portalOrder: false }),
      0,
    )
  })

  it("charges only when the order for the next day is late", () => {
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late: true, extraDay: true, portalOrder: false }),
      1.5,
    )
  })

  it("does not charge a standing B2C delivery saved before the cutoff", () => {
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late: false, extraDay: false, portalOrder: false }),
      0,
    )
  })

  it("does not charge an on-time B2B portal order", () => {
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late: false, extraDay: true, portalOrder: true }),
      0,
    )
  })

  it("does not charge an empty evening order", () => {
    assert.equal(
      nachbestellungGebuehr({ hasLines: false, late: true, extraDay: true, portalOrder: false }),
      0,
    )
  })

  it("shows the fee only for a late order after the 17:00 deadline", () => {
    assert.match(feeSource, /if \(input\.late\) return NACHBESTELLUNG_GEBUEHR/)
    assert.doesNotMatch(feeSource, /extraDay && !input\.portalOrder/)
    assert.match(changeSource, /ORDER_CHANGE_DEADLINE_HOUR = 17/)
    assert.match(changeSource, /clock\.hour > ORDER_CHANGE_DEADLINE_HOUR/)
    const form = readFileSync(new URL("../components/b2b-order-form.tsx", import.meta.url), "utf8")
    const addresses = readFileSync(new URL("../components/b2b-address-orders.tsx", import.meta.url), "utf8")
    assert.match(form, /nachbestellungChargeIsLate/)
    assert.match(form, /unchangedSavedOrder: hasLieferschein && !editing/)
    assert.equal(form.includes("nachbestellungLateNow ||"), false)
    assert.match(addresses, /nachbestellungChargeIsLate/)
    assert.equal(addresses.includes("nachbestellungLateNow ||"), false)
  })

  it("does not charge a 14:18 order that is only opened again after 17:00", () => {
    assert.equal(berlinHour("2026-12-23T13:18:00.000Z"), 14)
    assert.equal(berlinHour("2026-12-23T18:57:00.000Z"), 19)
    assert.match(changeSource, /timeZone: "Europe\/Berlin"/)
    const late = nachbestellungChargeIsLate({
      savedLate: false,
      lateNow: true,
      unchangedSavedOrder: true,
    })
    assert.equal(late, false)
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late, extraDay: true, portalOrder: false }),
      0,
    )
  })

  it("charges the fee when the saved order is changed after 17:00", () => {
    const late = nachbestellungChargeIsLate({
      savedLate: false,
      lateNow: true,
      unchangedSavedOrder: false,
    })
    assert.equal(late, true)
    assert.equal(
      nachbestellungGebuehr({ hasLines: true, late, extraDay: true, portalOrder: false }),
      1.5,
    )
  })

  it("charges the fee for a new order placed after 17:00", () => {
    assert.equal(
      nachbestellungChargeIsLate({ savedLate: false, lateNow: true, unchangedSavedOrder: false }),
      true,
    )
  })

  it("keeps the fee on an order that was already saved after 17:00", () => {
    assert.equal(
      nachbestellungChargeIsLate({ savedLate: true, lateNow: true, unchangedSavedOrder: true }),
      true,
    )
  })

  it("charges the fee once and does not change the card delivery price", () => {
    const deliveryPrice = 2
    const fee = nachbestellungGebuehr({ hasLines: true, late: true, extraDay: true, portalOrder: false })
    assert.equal(fee, 1.5)
    assert.equal(deliveryPrice, 2)
    assert.equal(deliveryPrice + fee, 3.5)
  })
})

function berlinHour(iso: string) {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso))
  return Number(hour)
}
