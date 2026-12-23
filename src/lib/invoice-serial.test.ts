import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { nextInvoiceSerial } from "./invoice-math.ts"

describe("invoice serial", () => {
  it("starts the next 2026 invoice at 1799 after the HubSpot number 1798", () => {
    assert.equal(nextInvoiceSerial(2026, { 2026: 1944 }, ["R26-1888", "R26-1942", "R26-1943"]), 1799)
  })

  it("fills the free numbers through 1887 before returning to the later series", () => {
    assert.equal(nextInvoiceSerial(2026, { 2026: 1800 }, ["R26-1799", "R26-1888", "R26-1943"]), 1800)
    const filled = []
    for (let serial = 1799; serial <= 1887; serial += 1) filled.push(`R26-${serial}`)
    filled.push("R26-1888", "R26-1942", "R26-1943")
    assert.equal(nextInvoiceSerial(2026, { 2026: 1888 }, filled), 1944)
  })

  it("keeps 1942 and 1943 and does not reuse a number that is already taken", () => {
    const filled = []
    for (let serial = 1799; serial <= 1887; serial += 1) filled.push(`R26-${serial}`)
    filled.push("R26-1888", "R26-1942", "R26-1943")
    assert.equal(nextInvoiceSerial(2026, { 2026: 1944 }, filled), 1944)
    assert.equal(nextInvoiceSerial(2026, { 2026: 1945 }, [...filled, "R26-1944"]), 1945)
  })

  it("does not start 2026 at 1765 or reuse a HubSpot serial below 1799", () => {
    assert.equal(nextInvoiceSerial(2026, {}, []), 1799)
    assert.notEqual(nextInvoiceSerial(2026, { 2026: 1765 }, ["R25-1798"]), 1765)
    assert.equal(nextInvoiceSerial(2026, { 2026: 1765 }, ["R25-1798"]), 1799)
  })

  it("keeps the old sequence for another year", () => {
    assert.equal(nextInvoiceSerial(2027, { 2027: 4 }, ["R27-0003"]), 4)
    assert.equal(nextInvoiceSerial(2027, {}, []), 1)
  })
})
