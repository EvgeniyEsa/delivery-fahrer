import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  amazonCsvRead,
  decodeAmazonCsv,
  isAmazonTransactionCsv,
  parseAmazonTransactionCsv,
} from "./amazon-transaction-csv.ts"
import { documentFile } from "./printen-expense-file.ts"
import { matchAuszug, type AuszugLine } from "./finance-auszug.ts"
import { expenseUploadKind } from "./printen-expense-file.ts"
import { receiptVat } from "./receipt-sort.ts"

const fixture = readFileSync(new URL("./fixtures/amazon-transaktionen.csv", import.meta.url))
const fixtureText = decodeAmazonCsv(fixture)

describe("Amazon Datumsbereichsbericht Transaktion CSV", () => {
  it("recognizes the Seller Central transaction report and keeps PDF JPEG PNG", () => {
    assert.equal(isAmazonTransactionCsv(fixture), true)
    assert.equal(isAmazonTransactionCsv(new TextEncoder().encode("%PDF-1.4")), false)
    assert.equal(expenseUploadKind(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])), "pdf")
    assert.equal(expenseUploadKind(new Uint8Array([0xff, 0xd8, 0xff, 0x00])), "jpeg")
    assert.equal(
      expenseUploadKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      "png",
    )
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const ledger = readFileSync(new URL("../components/printen-invoice-import.tsx", import.meta.url), "utf8")
    assert.match(inbox, /application\/pdf/)
    assert.match(inbox, /image\/jpeg/)
    assert.match(inbox, /image\/png/)
    assert.match(inbox, /\.csv/)
    assert.match(inbox, /amazonCsvRead/)
    assert.match(inbox, /saveAction\(data\)/)
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const store = readFileSync(new URL("./receipt-store.ts", import.meta.url), "utf8")
    assert.match(actions, /saveAmazonCsvReceipts/)
    assert.match(actions, /rows: rows\.map/)
    assert.match(actions, /fba: "FBA"/)
    assert.match(actions, /payout: "выплата Amazon"/)
    assert.match(actions, /amazon_sale: "продажа Amazon"/)
    assert.match(store, /for \(const row of input\.rows\)/)
    assert.equal(amazonCsvRead({ note: "Amazon CSV: 324 строк. Каждая транзакция будет записана отдельно. Расходы: 1.", fileName: "Transaktionen.csv" }), true)
    assert.equal(amazonCsvRead({ amazonCsv: true, note: "", fileName: "receipt.pdf" }), true)
    assert.equal(amazonCsvRead({ note: "Сумма найдена.", fileName: "invoice.pdf" }), false)
    assert.match(ledger, /application\/pdf/)
    assert.match(ledger, /\.csv/)
  })

  it("keeps a Werbekosten row of 58.71 as its own advertising expense", () => {
    const rows = parseAmazonTransactionCsv(
      [
        '"Datum","Transaktionsstatus","Transaktionstyp","Transaktionsnummer","Produktdetails","Artikelpreise gesamt","Gesamtsumme der Aktionsrabatte","Amazon-Gebühren","Andere","Summe (EUR)"',
        '"2.12.2026","Veröffentlicht","Service-Gebühren","---","Werbekosten","0","0","-58.71","0","-58.71"',
        '"3.12.2026","Veröffentlicht","Bezahlung der Bestellung","000-0000000-0000000","Printen","12.5","0","-3.67","8.05","16.88"',
      ].join("\n"),
    )
    assert.equal(rows.length, 2)
    assert.equal(rows[0]?.date, "2026-12-02")
    assert.equal(rows[0]?.amount, 58.71)
    assert.equal(rows[0]?.kind, "ads")
    assert.equal(rows[0]?.category, "werbung")
    assert.equal(rows[0]?.expense, true)
    assert.equal(rows[1]?.kind, "sale")
    assert.equal(rows[1]?.expense, false)
    assert.equal(documentFile(new TextEncoder().encode(fixtureText))?.ext, "csv")
  })

  it("reads the December Amazon file as 324 separate rows, not one amount 58.71", () => {
    const path = "/Users/kristinaesaulko/Downloads/Transaktionen für den Zeitraum 1.12.2026 – 23.12.2026.csv"
    const bytes = readFileSync(path)
    const rows = parseAmazonTransactionCsv(decodeAmazonCsv(bytes))
    assert.equal(isAmazonTransactionCsv(bytes), true)
    assert.equal(documentFile(bytes)?.ext, "csv")
    assert.equal(rows.length, 324)
    assert.equal(rows.filter((row) => row.expense).length, 1)
    assert.equal(rows.find((row) => row.amount === 58.71)?.date, "2026-12-02")
    assert.equal(rows.find((row) => row.amount === 58.71)?.kind, "ads")
    assert.equal(new Set(rows.map((row) => row.invoiceNumber)).size, 324)
  })

  it("creates one record per transaction row and ignores headers and totals", () => {
    const rows = parseAmazonTransactionCsv(
      `${fixtureText}\n"","Gesamt","","","","","","","","3847.81"\n`,
    )
    assert.equal(rows.length, 221)
    assert.equal(rows.every((row) => row.date.startsWith("2026-")), true)
    assert.equal(rows.some((row) => /gesamt/i.test(row.type) || /gesamt/i.test(row.description)), false)
    const subscriptions = rows.filter((row) => row.kind === "subscription" && row.amount === 46.41)
    assert.equal(subscriptions.length, 5)
    assert.deepEqual(
      subscriptions.map((row) => row.date),
      ["2026-11-28", "2026-10-28", "2026-09-28", "2026-08-28", "2026-07-29"],
    )
    assert.equal(rows.filter((row) => row.amount === 46.41 && row.kind === "subscription").length, 5)
    assert.equal(rows.some((row) => row.amount === 87.51 && row.date === "2026-10-13"), true)
    assert.equal(rows.some((row) => row.amount === 173.31), false)
    assert.equal(fixtureText.includes("173.31"), false)
  })

  it("maps subscription, fees, FBA, ads and payouts", () => {
    const rows = parseAmazonTransactionCsv(fixtureText)
    assert.equal(rows.filter((row) => row.kind === "subscription").every((row) => row.category === "gebuehr" && row.expense), true)
    assert.equal(rows.filter((row) => row.kind === "ads").every((row) => row.category === "werbung" && row.expense), true)
    assert.equal(rows.filter((row) => row.kind === "sale").every((row) => row.category === "amazon_sale" && !row.expense), true)
    assert.equal(rows.find((row) => row.kind === "payout")?.category, "payout")
    assert.equal(rows.find((row) => row.kind === "payout")?.expense, false)
    assert.equal(receiptVat(46.41, "gebuehr").rate, 19)
    assert.equal(receiptVat(12, "fba").rate, 19)
    assert.equal(receiptVat(173.31, "payout").counted, false)
    const extra = parseAmazonTransactionCsv(
      [
        '"Datum","Transaktionstyp","Produktdetails","Summe (EUR)"',
        '"18.10.2026","Übertrag","Auszahlung auf Bankkonto","173.31"',
        '"19.10.2026","Service-Gebühren","FBA-Gebühr","-12.00"',
        '"20.10.2026","Service-Gebühren","Verkaufsgebühren","-9.50"',
      ].join("\n"),
    )
    assert.equal(extra.length, 3)
    assert.equal(extra[0]?.amount, 173.31)
    assert.equal(extra[0]?.kind, "payout")
    assert.equal(extra[0]?.expense, false)
    assert.equal(extra[1]?.kind, "fba")
    assert.equal(extra[1]?.category, "fba")
    assert.equal(extra[2]?.category, "gebuehr")
  })

  it("marks a Revolut line when amount and date match an Amazon expense row", () => {
    const rows = parseAmazonTransactionCsv(fixtureText).filter((row) => row.expense)
    const lines: AuszugLine[] = [
      auszug("r1", "2026-07-30", 46.41, "Amazon"),
      auszug("r2", "2026-09-02", 46.41, "Amazon"),
      auszug("r3", "2026-09-30", 46.41, "Amazon"),
      auszug("r4", "2026-10-14", 87.51, "Amazon"),
      auszug("r5", "2026-10-19", 173.31, "Amazon Payments"),
    ]
    const matched = matchAuszug(
      lines,
      rows.map((row) => ({
        id: row.invoiceNumber,
        date: row.date,
        dateRecognized: true,
        gross: row.amount,
        seller: row.seller,
      })),
    )
    assert.equal(matched.lines.find((line) => line.id === "r1")?.status, "matched")
    assert.equal(matched.lines.find((line) => line.id === "r2")?.status, "matched")
    assert.equal(matched.lines.find((line) => line.id === "r3")?.status, "matched")
    assert.equal(matched.lines.find((line) => line.id === "r4")?.status, "matched")
    assert.equal(matched.lines.find((line) => line.id === "r5")?.status, "open")
  })
})

function auszug(id: string, date: string, amount: number, counterparty: string): AuszugLine {
  return {
    id,
    date,
    amount,
    signed: -amount,
    direction: "out",
    counterparty,
    purpose: "Kartenzahlung",
    bank: "revolut",
    column: "printen",
  }
}
