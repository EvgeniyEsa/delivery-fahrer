import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { financeAmazonResult } from "./finance-amazon.ts"
import {
  printenAccountProfit,
  printenFinanceEntries,
  printenFinanceTotals,
  printenReceiptVatTotal,
  printenReceiptVisible,
} from "./printen-finance.ts"

const lines = [
  { id: "p1", date: "2026-11-03", amount: 100, signed: -100, direction: "out" as const, counterparty: "Heidbüchel", purpose: "Printen", column: "printen" as const, bank: "revolut" as const },
  { id: "p2", date: "2026-11-12", amount: 40, signed: -40, direction: "out" as const, counterparty: "DHL", purpose: "Versand", column: "printen" as const, bank: "revolut" as const },
  { id: "p3", date: "2026-10-04", amount: 25, signed: -25, direction: "out" as const, counterparty: "Kockartz", purpose: "Rechnung", column: "printen" as const, bank: "revolut" as const },
  { id: "p7", date: "2026-10-08", amount: 30, signed: -30, direction: "out" as const, counterparty: "Heidbuechel", purpose: "Rechnung", column: "printen" as const, bank: "revolut" as const },
  { id: "p4", date: "2026-11-20", amount: 15, signed: -15, direction: "out" as const, counterparty: "Amazon", purpose: "Gebuehr", column: "printen" as const, bank: "revolut" as const },
  { id: "p5", date: "2026-11-21", amount: 80, signed: 80, direction: "in" as const, counterparty: "Amazon", purpose: "Auszahlung", column: "printen" as const, bank: "revolut" as const },
  { id: "p6", date: "2026-11-22", amount: 9, signed: -9, direction: "out" as const, counterparty: "Privat", purpose: "privat", column: "printen" as const, bank: "revolut" as const, private: true },
  { id: "b1", date: "2026-11-05", amount: 70, signed: -70, direction: "out" as const, counterparty: "Aral", purpose: "Diesel", column: "lieferung" as const, bank: "commerzbank" as const },
  { id: "b2", date: "2026-11-06", amount: 12, signed: -12, direction: "out" as const, counterparty: "Google Ads", purpose: "Werbung", column: "lieferung" as const, bank: "paypal" as const },
  { id: "g1", date: "2026-11-07", amount: 55, signed: -55, direction: "out" as const, counterparty: "Baumarkt", purpose: "Garten", column: "garten" as const, bank: "first" as const },
]

const receipts = [
  { id: "11111111-1111-4111-8111-111111111111", date: "2026-11-03", dateRecognized: true, gross: 100, seller: "Heidbüchel", category: "printen" as const },
  { id: "22222222-2222-4222-8222-222222222222", date: "2026-11-05", dateRecognized: true, gross: 70, seller: "Aral", category: "fuel" as const },
  { id: "33333333-3333-4333-8333-333333333333", date: "2026-11-07", dateRecognized: true, gross: 55, seller: "Baumarkt", category: "garten" as const },
  { id: "44444444-4444-4444-8444-444444444444", date: "2026-11-12", dateRecognized: true, gross: 40, seller: "DHL", category: "versand" as const },
  { id: "55555555-5555-4555-8555-555555555555", date: "2026-11-08", dateRecognized: true, gross: 18, seller: "Sonstiges", category: "other" as const },
]

describe("Printen account from the Finanzbericht Printen column", () => {
  it("puts bakery payments on purchases and the other Printen outflows on expenses", () => {
    const entries = printenFinanceEntries(lines, receipts)
    assert.deepEqual(
      entries.map((entry) => [entry.id, entry.kind, entry.amount]),
      [
        ["p1", "purchase", 100],
        ["p2", "expense", 40],
        ["p3", "expense", 25],
        ["p7", "expense", 30],
        ["p4", "expense", 15],
      ],
    )
    assert.equal(entries.find((entry) => entry.id === "p1")?.documentId, receipts[0].id)
    assert.equal(entries.find((entry) => entry.id === "p2")?.documentId, receipts[3].id)
  })

  it("keeps Brötli, Gartenarbeit, inflows, and private lines out", () => {
    const entries = printenFinanceEntries(lines, receipts)
    assert.equal(entries.some((entry) => entry.id === "b1" || entry.id === "b2" || entry.id === "g1" || entry.id === "p5" || entry.id === "p6"), false)
    assert.equal(entries.some((entry) => entry.documentId === receipts[1].id || entry.documentId === receipts[2].id || entry.documentId === receipts[4].id), false)
  })

  it("matches the Finanzbericht Printen expense and splits profit from Amazon revenue", () => {
    const entries = printenFinanceEntries(lines, receipts)
    const totals = printenFinanceTotals(entries)
    const finance = financeAmazonResult({
      year: 2026,
      orders: [{ date: "2026-11-18T10:00:00Z", status: "Shipped", amount: "200.00", currency: "EUR" }],
      lines,
    })
    assert.equal(totals.purchases, 100)
    assert.equal(totals.expenses, 110)
    assert.equal(totals.spent, 210)
    assert.equal(totals.spent, finance.columns.printen)
    assert.equal(printenAccountProfit(200, totals.spent), -10)
  })

  it("opens only Printen-column receipts for the Printen account", () => {
    assert.equal(printenReceiptVisible("printen"), true)
    assert.equal(printenReceiptVisible("versand"), true)
    assert.equal(printenReceiptVisible("verpackung"), true)
    assert.equal(printenReceiptVisible("gebuehr"), true)
    assert.equal(printenReceiptVisible("werbung"), true)
    assert.equal(printenReceiptVisible("lizenz"), true)
    assert.equal(printenReceiptVisible("fuel"), false)
    assert.equal(printenReceiptVisible("ads"), false)
    assert.equal(printenReceiptVisible("garten"), false)
    assert.equal(printenReceiptVisible("other"), false)
    assert.equal(printenReceiptVisible("broetli"), false)
  })

  it("keeps the Brötchen part of a mixed bakery invoice out of Printen VAT", () => {
    assert.equal(
      printenReceiptVatTotal(
        [
          { date: "2026-11-20", category: "broetli", gross: 153.84 },
          { date: "2026-11-20", category: "printen", gross: 166.4 },
          { date: "2026-11-20", category: "verpackung", gross: 119 },
        ],
        2026,
      ),
      29.89,
    )
  })

  it("sums Mehrwertsteuer only from Printen-column receipts", () => {
    assert.equal(
      printenReceiptVatTotal([
        { date: "2026-12-20", category: "printen", gross: 901 },
        { date: "2026-11-10", category: "printen", gross: 223.59 },
        { date: "2026-11-05", category: "fuel", gross: 70 },
        { date: "2026-11-07", category: "garten", gross: 55 },
        { date: "2026-11-08", category: "other", gross: 18 },
        { date: "2025-12-20", category: "printen", gross: 107 },
      ],
      2026,
    ),
      73.57,
    )
    assert.equal(
      printenReceiptVatTotal(
        [
          { date: "2026-12-20", category: "printen", gross: 901 },
          { date: "2026-11-10", category: "printen", gross: 223.59 },
        ],
        2026,
        "2026-11",
      ),
      14.63,
    )
  })

  it("feeds the Printen account and the office ledger from the Printen column", () => {
    const printen = readFileSync(new URL("../app/printen/page.tsx", import.meta.url), "utf8")
    const ledger = readFileSync(new URL("../app/(dashboard)/ledger/page.tsx", import.meta.url), "utf8")
    const profit = readFileSync(new URL("./printen-profit.ts", import.meta.url), "utf8")
    const document = readFileSync(new URL("../app/printen-document/route.ts", import.meta.url), "utf8")
    const board = readFileSync(new URL("../components/printen-ledger-board.tsx", import.meta.url), "utf8")
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    for (const source of [printen, ledger]) {
      assert.match(source, /printenFinanceEntries/)
      assert.match(source, /printenFinanceTotals/)
      assert.match(source, /receiptVatRows=\{receipts\}/)
      assert.match(source, /listAuszugLines/)
      assert.doesNotMatch(source, /ledgerTotals/)
      assert.doesNotMatch(source, /loadPrintenProfit/)
    }
    assert.match(board, /Mehrwertsteuer/)
    assert.match(board, /printenReceiptVatTotal/)
    assert.match(inbox, /Mehrwertsteuer по загруженным чекам/)
    assert.match(inbox, /DATEV, Kz 66, Vorsteuer/)
    assert.match(inbox, /lieferung: \["fuel", "ads", "broetli", "other"\]/)
    assert.match(inbox, /printen: \["printen", "lizenz", "versand", "verpackung", "gebuehr", "werbung"\]/)
    const finance = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(finance, /expandBakeryReceipts/)
    assert.match(printen, /expandBakeryReceipts/)
    assert.match(ledger, /expandBakeryReceipts/)
    assert.match(profit, /printenFinanceEntries/)
    assert.match(document, /printenReceiptVisible/)
  })
})
