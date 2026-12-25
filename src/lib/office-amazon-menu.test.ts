import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"

const root = new URL("../", import.meta.url)

function source(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

describe("office Amazon menu", () => {
  it("removes Amazon and Amazon Заказы from the office sidebar", () => {
    const sidebar = source("components/app-sidebar.tsx")
    assert.equal(sidebar.includes('title: "Amazon"'), false)
    assert.equal(sidebar.includes("Amazon Заказы"), false)
    assert.equal(sidebar.includes('href: "/amazon"'), false)
    assert.equal(sidebar.includes('href: "/amazon/orders"'), false)
    assert.match(sidebar, /href: "\/finance"/)
  })

  it("removes the office Amazon pages and keeps Amazon in Finanzbericht", () => {
    assert.equal(existsSync(new URL("app/(dashboard)/amazon/page.tsx", root)), false)
    assert.equal(existsSync(new URL("app/(dashboard)/amazon/orders/page.tsx", root)), false)
    assert.equal(existsSync(new URL("app/(dashboard)/amazon/orders/actions.ts", root)), true)
    const finance = source("app/(dashboard)/finance/page.tsx")
    assert.match(finance, /FinanceAmazonLive/)
    assert.match(finance, /readSavedAmazonOrders/)
    assert.match(finance, /getAmazonBalances/)
  })

  it("keeps Amazon sales totals in Printen accounting without the office Amazon list", () => {
    const ledger = source("app/(dashboard)/ledger/page.tsx")
    assert.equal(ledger.includes("AmazonOrderLedger"), false)
    assert.match(ledger, /loadAmazonSpOrders/)
    assert.match(ledger, /amazonOrdersTotal/)
    assert.match(source("app/printen/page.tsx"), /AmazonOrderLedger/)
  })
})
