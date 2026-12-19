import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  amazonOrderStatusLabel,
  formatAmazonOrderDate,
  formatAmazonSalesTotal,
  sortAmazonOrdersNewestFirst,
} from "./amazon-sp-order-view.ts"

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

  it("sums every sale and leaves canceled orders out", () => {
    const orders = [
      { status: "Shipped", amount: "27.49", currency: "EUR" },
      { status: "Unshipped", amount: "46.80", currency: "EUR" },
      { status: "Pending", amount: "10.00", currency: "EUR" },
      { status: "Canceled", amount: "8.50", currency: "EUR" },
      { status: "Cancelled", amount: "1.20", currency: "EUR" },
      { status: "Shipped", amount: "", currency: "EUR" },
      { status: "Shipped", amount: null, currency: "" },
    ]
    assert.equal(formatAmazonSalesTotal(orders), "84,29\u00a0€")
    assert.equal(formatAmazonSalesTotal([]), "")
    assert.equal(formatAmazonSalesTotal([{ status: "Canceled", amount: "8.50", currency: "EUR" }]), "")
  })

  it("uses the Russian date and status on the Amazon orders page", () => {
    const page = readFileSync(new URL("../app/(dashboard)/amazon/orders/page.tsx", import.meta.url), "utf8")
    assert.match(page, /sortAmazonOrdersNewestFirst\(orders\)/)
    assert.match(page, /formatAmazonOrderDate\(order\.date\)/)
    assert.match(page, /amazonOrderStatusLabel\(order\.status\)/)
    assert.equal(page.includes("order.date.slice(0, 10)"), false)
    assert.match(page, /summary-zebra/)
    assert.match(page, /formatAmazonSalesTotal\(orders\)/)
  })

  it("shows the same Amazon orders on the Printen ledger", () => {
    const ledger = readFileSync(new URL("../components/amazon-order-ledger.tsx", import.meta.url), "utf8")
    const office = readFileSync(new URL("../app/(dashboard)/ledger/page.tsx", import.meta.url), "utf8")
    const printen = readFileSync(new URL("../app/printen/page.tsx", import.meta.url), "utf8")
    assert.match(ledger, /loadAmazonSpOrders/)
    assert.match(ledger, /loadOrderItems/)
    assert.match(ledger, /AmazonItemsFill/)
    assert.match(ledger, /formatAmazonOrderItems/)
    assert.match(ledger, /sortAmazonOrdersNewestFirst/)
    assert.match(ledger, /summary-zebra/)
    assert.match(ledger, /formatAmazonSalesTotal\(orders\)/)
    assert.match(office, /AmazonOrderLedger/)
    assert.match(printen, /AmazonOrderLedger/)
  })

  it("keeps the Amazon order list off the Printen portal until the left tab is opened", () => {
    const printen = readFileSync(new URL("../app/printen/page.tsx", import.meta.url), "utf8")
    const nav = readFileSync(new URL("../components/printen-portal-nav.tsx", import.meta.url), "utf8")
    assert.match(nav, /Все заказы Amazon/)
    assert.match(nav, /\/printen\?tab=amazon/)
    assert.match(printen, /tab === "amazon"/)
    assert.match(printen, /PrintenPortalNav active="amazon"/)
    assert.equal(printen.includes("<AmazonOrderLedger />\n      <PrintenLedgerBoard"), false)
  })
})
