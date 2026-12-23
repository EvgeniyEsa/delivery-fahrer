import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { catalogPurchaseMismatches } from "./profit-catalog-check.ts"
import type { PurchaseInvoice, PurchaseLine, SaleLine } from "./profit-entities.ts"
import { saleMargin } from "./profit-margin.ts"
import { purchaseLineCost } from "./profit-purchase.ts"

const invoice: PurchaseInvoice = {
  id: "heidbuechel-rechnung-3050",
  bakery: "Heidbüchel",
  invoiceNumber: "3050",
  invoiceDate: "2026-12-01",
  periodFrom: "2026-11-24",
  periodTo: "2026-11-30",
  amountGross: 488.48,
  goodsValue: 456.52,
  vat: 31.96,
  vatRate: 7,
  pdf: "",
  priceList: "",
}

const line: PurchaseLine = {
  invoiceId: invoice.id,
  article: "0001",
  sku: "H1",
  name: "Brötchen",
  quantity: 437,
  bruttopreis: 0.48,
  discountPercent: 35,
  lineTotal: 136.34,
}

const sale: SaleLine = {
  source: "subscription-b2c",
  orderNumber: "sub:1:2026-11-25",
  customer: "Karte",
  deliveryDate: "2026-11-25",
  sku: "H1",
  name: "Brötchen",
  quantity: 2,
  salePrice: 0.5,
  amount: 1,
}

describe("profit margin", () => {
  it("uses the invoice line total after the baker discount as cost", () => {
    assert.equal(purchaseLineCost(line), 136.34)
  })

  it("subtracts purchase cost from the catalog sale price", () => {
    const margin = saleMargin(sale, [line], [invoice])
    assert.equal(margin.saleAmount, 1)
    assert.equal(margin.costAmount, 0.62)
    assert.equal(margin.margin, 0.38)
    assert.equal(margin.gap, "")
  })

  it("marks a sale without a purchase price as a gap and does not use zero cost", () => {
    const margin = saleMargin({ ...sale, sku: "M1", deliveryDate: "2026-10-02" }, [line], [invoice])
    assert.equal(margin.costAmount, null)
    assert.equal(margin.margin, null)
    assert.match(margin.gap, /закупочной/)
  })

  it("reports catalog price differences without changing the catalog price", () => {
    const mismatches = catalogPurchaseMismatches(
      [
        { sku: "H1", name: "Brötchen", price: 0.5 },
        { sku: "H35", name: "Weltmeisterbrötchen", price: 0.9 },
      ],
      [line, { ...line, sku: "H35", name: "Weltmeisterbrötchen", bruttopreis: 0.85 }],
    )
    assert.deepEqual(mismatches.map((row) => [row.sku, row.catalog, row.bruttopreis]), [
      ["H1", 0.5, 0.48],
      ["H35", 0.9, 0.85],
    ])
  })
})
