import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  AMAZON_ORDERS_REFRESH_MS,
  amazonOrderMonthGroups,
  amazonOrderMonthLabel,
  amazonOrderMonthProducts,
  amazonOrderStatusLabel,
  amazonOrdersTotal,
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
    assert.equal(amazonOrdersTotal(orders), 84.29)
    assert.equal(amazonOrdersTotal([]), 0)
  })

  it("keeps December apart from November and names the month", () => {
    const orders = [
      { orderId: "nov", date: "2026-11-30T10:00:00Z", status: "Shipped", amount: "10.00", currency: "EUR" },
      { orderId: "dec-old", date: "2026-12-01T10:00:00Z", status: "Shipped", amount: "20.00", currency: "EUR" },
      { orderId: "dec-new", date: "2026-12-20T10:00:00Z", status: "Unshipped", amount: "5.50", currency: "EUR" },
      { orderId: "blank", date: "", status: "Pending", amount: null, currency: "EUR" },
    ]
    const groups = amazonOrderMonthGroups(orders)
    assert.deepEqual(groups.map((group) => group.month), ["2026-12", "2026-11", ""])
    assert.deepEqual(groups[0]?.orders.map((order) => order.orderId), ["dec-new", "dec-old"])
    assert.equal(amazonOrderMonthLabel("2026-12"), "Декабрь 2026")
    assert.equal(amazonOrdersTotal(groups[0]?.orders ?? []), 25.5)
    assert.equal(amazonOrdersTotal(groups[1]?.orders ?? []), 10)
  })

  it("counts what was sold in a month and leaves a canceled order out of the sale", () => {
    const orders = [
      { orderId: "a", date: "2026-12-02T10:00:00Z", status: "Shipped", amount: "20.00", currency: "EUR" },
      { orderId: "b", date: "2026-12-03T10:00:00Z", status: "Canceled", amount: "8.00", currency: "EUR" },
      { orderId: "c", date: "2026-12-04T10:00:00Z", status: "Unshipped", amount: "12.00", currency: "EUR" },
    ]
    const items = {
      a: [{ title: "Kräuter-Printen", quantity: 2 }],
      b: [{ title: "Kräuter-Printen", quantity: 1 }],
      c: [{ title: "Spekulatius", quantity: 3 }],
    }
    assert.deepEqual(amazonOrderMonthProducts(orders, items), [
      { title: "Spekulatius", quantity: 3 },
      { title: "Kräuter-Printen", quantity: 2 },
    ])
  })

  it("uses the Russian date and status on the Amazon orders table", () => {
    const ledger = readFileSync(new URL("../components/amazon-order-ledger.tsx", import.meta.url), "utf8")
    const table = readFileSync(new URL("../components/amazon-order-table.tsx", import.meta.url), "utf8")
    assert.match(ledger, /AmazonOrderTable/)
    assert.match(table, /amazonOrderMonthGroups\(orders\)/)
    assert.match(table, /formatAmazonOrderDate\(order\.date\)/)
    assert.match(table, /amazonOrderStatusLabel\(order\.status\)/)
    assert.equal(table.includes("order.date.slice(0, 10)"), false)
    assert.match(table, /summary-zebra/)
    assert.match(table, /formatAmazonSalesTotal/)
    assert.match(table, /data-amazon-month/)
    const dateAt = table.indexOf(">Дата<")
    const numberAt = table.indexOf(">Номер<")
    const itemAt = table.indexOf(">Товар<")
    const statusAt = table.indexOf(">Статус<")
    const amountAt = table.indexOf(">Сумма<")
    assert.equal(dateAt > 0, true)
    assert.equal(numberAt > dateAt, true)
    assert.equal(itemAt > numberAt, true)
    assert.equal(statusAt > itemAt, true)
    assert.equal(amountAt > statusAt, true)
  })

  it("shows the same Amazon orders on the Printen ledger", () => {
    const ledger = readFileSync(new URL("../components/amazon-order-ledger.tsx", import.meta.url), "utf8")
    const table = readFileSync(new URL("../components/amazon-order-table.tsx", import.meta.url), "utf8")
    const office = readFileSync(new URL("../app/(dashboard)/ledger/page.tsx", import.meta.url), "utf8")
    const printen = readFileSync(new URL("../app/printen/page.tsx", import.meta.url), "utf8")
    assert.match(ledger, /loadAmazonSpOrders/)
    assert.match(ledger, /loadOrderItems/)
    assert.match(ledger, /AmazonItemsFill/)
    assert.match(ledger, /AmazonOrderTable/)
    assert.match(table, /formatAmazonOrderItems/)
    assert.match(table, /amazonOrderMonthGroups/)
    assert.match(table, /summary-zebra/)
    assert.match(table, /formatAmazonSalesTotal/)
    assert.match(ledger, /Данные обновляются здесь автоматически\./)
    assert.match(ledger, /AmazonOrdersRefresh/)
    assert.equal(office.includes("AmazonOrderLedger"), false)
    assert.match(printen, /AmazonOrderLedger/)
  })

  it("refreshes the Amazon order list while the page stays open", () => {
    const refresh = readFileSync(new URL("../components/amazon-orders-refresh.tsx", import.meta.url), "utf8")
    assert.equal(AMAZON_ORDERS_REFRESH_MS, 60_000)
    assert.match(refresh, /AMAZON_ORDERS_REFRESH_MS/)
    assert.match(refresh, /router\.refresh\(\)/)
    assert.match(refresh, /visibilitychange/)
    assert.match(refresh, /document\.visibilityState === "visible"/)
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

  it("shows the Amazon order total in Выручка", () => {
    const printen = readFileSync(new URL("../app/printen/page.tsx", import.meta.url), "utf8")
    const office = readFileSync(new URL("../app/(dashboard)/ledger/page.tsx", import.meta.url), "utf8")
    const board = readFileSync(new URL("../components/printen-ledger-board.tsx", import.meta.url), "utf8")
    assert.match(board, /label="Выручка"/)
    assert.match(printen, /loadAmazonSpOrders/)
    assert.match(printen, /amazonOrdersTotal/)
    assert.match(printen, /sales=\{amazonSales\}/)
    assert.equal(printen.includes("sales={profit.amazonTurnover}"), false)
    assert.match(office, /loadAmazonSpOrders/)
    assert.match(office, /amazonOrdersTotal/)
    assert.match(office, /sales=\{amazonSales\}/)
    assert.equal(office.includes("sales={profit.amazonTurnover}"), false)
  })
})
