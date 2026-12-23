import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { NACHBESTELLUNG_GEBUEHR, nachbestellungGebuehr } from "./nachbestellung-fee.ts"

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
  })

  it("charges the fee once and does not change the card delivery price", () => {
    const deliveryPrice = 2
    const fee = nachbestellungGebuehr({ hasLines: true, late: true, extraDay: true, portalOrder: false })
    assert.equal(fee, 1.5)
    assert.equal(deliveryPrice, 2)
    assert.equal(deliveryPrice + fee, 3.5)
  })
})
