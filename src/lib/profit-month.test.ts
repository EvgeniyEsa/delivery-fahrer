import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { parseBankStatementText, reconcileBank } from "./profit-bank.ts"
import type { PurchaseInvoice, PurchaseLine, SaleLine } from "./profit-entities.ts"
import { buildProfitMonth } from "./profit-month.ts"
import { buildProfitQuarter } from "./profit-quarter.ts"

const invoice: PurchaseInvoice = {
  id: "inv",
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
  invoiceId: "inv",
  article: "0001",
  sku: "H1",
  name: "Brötchen",
  quantity: 10,
  bruttopreis: 0.48,
  discountPercent: 35,
  lineTotal: 3.12,
}

function sale(date: string): SaleLine {
  return {
    source: "subscription-b2c",
    orderNumber: `sub:1:${date}`,
    customer: "Karte",
    deliveryDate: date,
    sku: "H1",
    name: "Brötchen",
    quantity: 2,
    salePrice: 0.5,
    amount: 1,
  }
}

const emptyBank = reconcileBank({ statement: null, lines: [], documents: [] })

describe("profit month and quarter", () => {
  it("does not close net profit when cost, tax or the bank statement is missing", () => {
    const month = buildProfitMonth({
      month: "2026-10",
      sales: [sale("2026-10-05")],
      deliveries: [{ customer: "Karte", date: "2026-10-05", units: 1, cardPrice: 1.5, amount: 1.5 }],
      fees: [{ customer: "Karte", deliveryDate: "2026-10-05", late: true, extraDay: false, amount: 1.5 }],
      invoices: [],
      lines: [],
      expenses: [],
      tax: null,
      losses: [],
      bank: emptyBank,
    })
    assert.equal(month.goodsRevenue, 1)
    assert.equal(month.deliveryRevenue, 1.5)
    assert.equal(month.nachbestellungRevenue, 1.5)
    assert.equal(month.cogs, null)
    assert.equal(month.netProfit, null)
    assert.equal(month.complete, false)
    assert.equal(emptyBank.closed, false)
    assert.match(emptyBank.note, /не загружена/)
  })

  it("builds October, November and December and a quarter total", () => {
    const months = ["2026-10", "2026-11", "2026-12"].map((month) =>
      buildProfitMonth({
        month,
        sales: [sale(`${month}-05`)],
        deliveries: [],
        fees: [],
        invoices: [invoice],
        lines: [line],
        expenses: [{ date: `${month}-05`, kind: "fuel", amount: 10, vat: null, document: "чек", comment: "" }],
        tax: { month, revenueNet: 1, outputVat7: 0.07, outputVat19: 0, inputVat: 0, vatPayable: 0.07 },
        losses: [],
        bank: {
          uploaded: true,
          closed: true,
          matches: [],
          missing: [],
          documentsWithoutPayment: [],
          note: "",
        },
      }),
    )
    const quarter = buildProfitQuarter(months)
    assert.deepEqual(quarter.months.map((row) => row.month), ["2026-10", "2026-11", "2026-12"])
    assert.equal(quarter.goodsRevenue, 3)
    assert.equal(quarter.expenses, 30)
    assert.equal(quarter.complete, true)
    assert.equal(quarter.netProfit, roundish(months))
  })

  it("highlights a statement operation that has no receipt", () => {
    const lines = parseBankStatementText("2026-11-12;-40,00;Aral;Diesel\n", "stmt")
    const bank = reconcileBank({
      statement: {
        id: "stmt",
        bank: "Bank",
        account: "",
        periodFrom: "2026-11-01",
        periodTo: "2026-11-30",
        uploadedAt: "",
        fileName: "auszug.csv",
        lineCount: 1,
        inflow: 0,
        outflow: 40,
      },
      lines,
      documents: [],
    })
    assert.equal(bank.missing.length, 1)
    assert.equal(bank.missing[0]?.expected, "fuel-receipt")
    assert.equal(bank.closed, false)
  })
})

function roundish(months: Array<{ netProfit: number | null }>) {
  return Math.round(months.reduce((sum, row) => sum + (row.netProfit ?? 0), 0) * 100) / 100
}
