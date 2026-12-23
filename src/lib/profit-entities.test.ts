import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  readBankStatement,
  readBankStatementLine,
  readDeliveryCharge,
  readLoss,
  readNachbestellungFee,
  readOperatingExpense,
  readProfitTaxMonth,
  readPurchaseInvoice,
  readPurchaseLine,
  readSaleLine,
  readSupportingDocument,
} from "./profit-entities.ts"

describe("profit entities", () => {
  it("keeps a Heidbüchel purchase invoice and rejects a row without a number", () => {
    const invoice = readPurchaseInvoice({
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
      pdf: "invoice.pdf",
      priceList: "prices.json",
    })
    assert.equal(invoice?.amountGross, 488.48)
    assert.equal(readPurchaseInvoice({ id: "x" }), null)
  })

  it("keeps a purchase line with Bruttopreis and quantity", () => {
    const line = readPurchaseLine({
      invoiceId: "heidbuechel-rechnung-3050",
      article: "0001",
      sku: "H1",
      name: "Brötchen",
      quantity: 437,
      bruttopreis: 0.48,
      discountPercent: 35,
      lineTotal: 136.34,
    })
    assert.equal(line?.bruttopreis, 0.48)
    assert.equal(readPurchaseLine({ sku: "H1", quantity: 0 }), null)
  })

  it("prices a sale from the given catalog price and leaves a missing price empty", () => {
    const sale = readSaleLine({
      source: "subscription-b2c",
      orderNumber: "sub:1:2026-11-02",
      customer: "Karte",
      deliveryDate: "2026-11-02",
      sku: "H1",
      name: "Brötchen",
      quantity: 2,
      salePrice: 0.5,
    })
    assert.equal(sale?.amount, 1)
    assert.equal(readSaleLine({ source: "subscription-b2c", orderNumber: "1", deliveryDate: "2026-11-02", sku: "H1", name: "Brötchen", quantity: 2, salePrice: null })?.amount, null)
  })

  it("takes delivery from the customer card and does not invent 2 euro", () => {
    const charge = readDeliveryCharge({ customer: "Karte", date: "2026-11-02", units: 1, cardPrice: 1.5 })
    assert.equal(charge?.amount, 1.5)
    assert.equal(readDeliveryCharge({ customer: "Karte", date: "2026-11-02", units: 1, cardPrice: null })?.amount, null)
  })

  it("stores the Nachbestellung fee, an expense, a tax month and a loss", () => {
    assert.equal(readNachbestellungFee({ customer: "Karte", deliveryDate: "2026-11-03", late: true, extraDay: false, amount: 1.5 })?.amount, 1.5)
    assert.equal(readOperatingExpense({ date: "2026-11-03", kind: "fuel", amount: 40, vat: null, document: "чек", comment: "" })?.kind, "fuel")
    assert.equal(readProfitTaxMonth({ month: "2026-11", vatPayable: null })?.month, "2026-11")
    assert.equal(readLoss({ date: "2026-11-04", kind: "refund", amount: 3, reference: "1001", comment: "" })?.kind, "refund")
    assert.equal(readOperatingExpense({ date: "2026-11-03", kind: "salary", amount: 40 }), null)
  })

  it("keeps a bank statement line and a supporting document", () => {
    assert.equal(readBankStatement({ id: "a", bank: "Bank", account: "1", periodFrom: "2026-10-01", periodTo: "2026-12-31", uploadedAt: "", fileName: "auszug.csv", lineCount: 1, inflow: 0, outflow: 10 })?.lineCount, 1)
    assert.equal(readBankStatementLine({ id: "l1", statementId: "a", date: "2026-11-30", amount: 488.48, direction: "out", counterparty: "Heidbüchel", purpose: "3050", operationNumber: "9" })?.direction, "out")
    assert.equal(readSupportingDocument({ id: "d1", kind: "fuel-receipt", date: "2026-11-12", amount: 40, counterparty: "Aral", number: "77", fileName: "fuel.jpg", linkedId: "" })?.kind, "fuel-receipt")
    assert.equal(readBankStatementLine({ id: "l1", statementId: "a", date: "2026-11-30", amount: -1, direction: "out" }), null)
  })
})
