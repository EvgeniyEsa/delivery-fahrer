import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { invoiceCoversPeriod, invoiceDraftPeriod, storedInvoiceDraftFits } from "./invoice-math.ts"

describe("invoice period across months", () => {
  it("keeps a B2C invoice inside one calendar month when the dates stay in that month", () => {
    assert.deepEqual(invoiceDraftPeriod("b2c", "2026-12-01", "2026-12-31", ["2026-12-05", "2026-12-19"]), {
      periodFrom: "2026-12-01",
      periodTo: "2026-12-31",
    })
  })

  it("keeps several months on one B2C invoice when the chosen dates span those months", () => {
    assert.deepEqual(invoiceDraftPeriod("b2c", "2026-08-01", "2026-12-31", ["2026-11-28", "2026-12-26"]), {
      periodFrom: "2026-08-01",
      periodTo: "2026-12-31",
    })
  })

  it("keeps a B2B invoice on the first and last delivery inside the chosen dates", () => {
    assert.deepEqual(invoiceDraftPeriod("b2b", "2026-08-01", "2026-12-31", ["2026-11-16", "2026-12-01"]), {
      periodFrom: "2026-11-16",
      periodTo: "2026-12-01",
    })
  })

  it("treats a saved multi-month invoice as covering each billing month inside it", () => {
    const invoice = { periodFrom: "2026-08-01", periodTo: "2026-12-31" }
    assert.equal(invoiceCoversPeriod(invoice, { from: "2026-11-01", to: "2026-11-30" }), true)
    assert.equal(invoiceCoversPeriod(invoice, { from: "2026-12-01", to: "2026-12-31" }), true)
    assert.equal(invoiceCoversPeriod(invoice, { from: "2026-07-01", to: "2026-07-31" }), false)
  })

  it("asks the invoice draft to use the chosen period instead of the first month only", () => {
    const source = readFileSync(new URL("./invoices.ts", import.meta.url), "utf8")
    assert.match(source, /invoiceDraftPeriod\(/)
    assert.equal(source.includes("periodFrom = `${year}-${month}-01`"), false)
  })

  it("drops a saved B2C draft that still covers only the first month of a longer range", () => {
    const chosen = { clientKey: "boris hamann", from: "2026-08-01", to: "2026-12-31" }
    assert.equal(
      storedInvoiceDraftFits(
        {
          clientKey: "boris hamann",
          from: "2026-08-01",
          to: "2026-12-31",
          periodFrom: "2026-08-01",
          periodTo: "2026-08-31",
          segment: "b2c",
        },
        chosen,
      ),
      false,
    )
    assert.equal(
      storedInvoiceDraftFits(
        {
          clientKey: "boris hamann",
          from: "2026-08-01",
          to: "2026-12-31",
          periodFrom: "2026-08-01",
          periodTo: "2026-12-31",
          segment: "b2c",
        },
        chosen,
      ),
      true,
    )
    assert.equal(
      storedInvoiceDraftFits(
        {
          clientKey: "boris hamann",
          from: "2026-12-01",
          to: "2026-12-31",
          periodFrom: "2026-12-01",
          periodTo: "2026-12-31",
          segment: "b2c",
        },
        { clientKey: "boris hamann", from: "2026-12-01", to: "2026-12-31" },
      ),
      true,
    )
  })

  it("clears the old draft when the client or the chosen dates change", () => {
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    assert.match(board, /storedInvoiceDraftFits/)
    assert.match(board, /setDraft\(null\)/)
    assert.match(board, /onChange=\{\(nextFrom, nextTo\) => \{/)
  })
})
