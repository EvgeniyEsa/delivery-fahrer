import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { amazonOrderStatusLabel, formatAmazonOrderDate, sortAmazonOrdersNewestFirst } from "./amazon-sp-order-view.ts"

describe("amazon order list labels", () => {
  it("shows the purchase day as day.month.year", () => {
    assert.equal(formatAmazonOrderDate("2026-09-17T09:15:35Z"), "17.09.2026")
    assert.equal(formatAmazonOrderDate("2026-10-01T15:00:16Z"), "01.10.2026")
    assert.equal(formatAmazonOrderDate("2026-12-18"), "18.12.2026")
    assert.equal(formatAmazonOrderDate(""), "")
    assert.equal(formatAmazonOrderDate("not-a-date"), "not-a-date")
  })

  it("translates the statuses Amazon actually returns", () => {
    assert.equal(amazonOrderStatusLabel("Shipped"), "отправлен")
    assert.equal(amazonOrderStatusLabel("Canceled"), "отменён")
    assert.equal(amazonOrderStatusLabel("Cancelled"), "отменён")
    assert.equal(amazonOrderStatusLabel("Unshipped"), "не отправлен")
    assert.equal(amazonOrderStatusLabel("Pending"), "ожидает")
    assert.equal(amazonOrderStatusLabel("PartiallyShipped"), "частично отправлен")
    assert.equal(amazonOrderStatusLabel("Unfulfillable"), "не может быть выполнен")
    assert.equal(amazonOrderStatusLabel("InvoiceUnconfirmed"), "счёт не подтверждён")
    assert.equal(amazonOrderStatusLabel("PendingAvailability"), "ожидает наличия")
    assert.equal(amazonOrderStatusLabel("SomethingElse"), "SomethingElse")
    assert.equal(amazonOrderStatusLabel(""), "")
  })

  it("orders by the purchase date, newest first, not by the printed day.month.year", () => {
    const orders = [
      { orderId: "old", date: "2026-09-17T09:15:35Z" },
      { orderId: "new", date: "2026-10-01T15:00:16Z" },
      { orderId: "same-later", date: "2026-10-01T16:00:00Z" },
      { orderId: "blank", date: "" },
    ]
    const sorted = sortAmazonOrdersNewestFirst(orders)
    assert.deepEqual(sorted.map((order) => order.orderId), ["same-later", "new", "old", "blank"])
    const printed = sorted.map((order) => formatAmazonOrderDate(order.date))
    const september = printed.indexOf("17.09.2026")
    const october = printed.indexOf("01.10.2026")
    assert.ok(october >= 0 && september > october)
    const byPrintedText = [...printed].sort((left, right) => right.localeCompare(left))
    assert.notDeepEqual(printed, byPrintedText)
  })

  it("uses the Russian date and status on the Amazon orders page", () => {
    const page = readFileSync(new URL("../app/(dashboard)/amazon/orders/page.tsx", import.meta.url), "utf8")
    assert.match(page, /sortAmazonOrdersNewestFirst\(orders\)/)
    assert.match(page, /formatAmazonOrderDate\(order\.date\)/)
    assert.match(page, /amazonOrderStatusLabel\(order\.status\)/)
    assert.equal(page.includes("order.date.slice(0, 10)"), false)
    assert.match(page, /summary-zebra/)
  })

  it("shows the same Amazon orders on the Printen ledger", () => {
    const ledger = readFileSync(new URL("../components/amazon-order-ledger.tsx", import.meta.url), "utf8")
    const office = readFileSync(new URL("../app/(dashboard)/ledger/page.tsx", import.meta.url), "utf8")
    const printen = readFileSync(new URL("../app/printen/page.tsx", import.meta.url), "utf8")
    assert.match(ledger, /loadAmazonSpOrders/)
    assert.match(ledger, /readCachedOrderItems/)
    assert.match(ledger, /formatAmazonOrderItems/)
    assert.match(ledger, /sortAmazonOrdersNewestFirst/)
    assert.match(ledger, /summary-zebra/)
    assert.match(office, /AmazonOrderLedger/)
    assert.match(printen, /AmazonOrderLedger/)
  })
})
