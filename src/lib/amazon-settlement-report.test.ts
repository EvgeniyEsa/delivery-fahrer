import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  amazonSettlementColumn,
  amazonSettlementExpenseBooks,
  amazonSettlementRows,
  withAmazonSettlementAuszugLines,
  isAmazonSettlementReport,
  matchAmazonSettlementAuszug,
  parseAmazonSettlementReport,
} from "./amazon-settlement-report.ts"
import { auszugBankTone } from "./finance-bank.ts"
import { matchAuszug } from "./finance-auszug.ts"
import { financeReport, periodYear } from "./finance-report.ts"
import { documentFile } from "./printen-expense-file.ts"

const txt = readFileSync(new URL("./fixtures/amazon-settlement-v2.txt", import.meta.url), "utf8")
const xml = readFileSync(new URL("./fixtures/amazon-settlement.xml", import.meta.url), "utf8")

describe("Amazon settlement report txt and xml", () => {
  it("reads period, payout date, payout amount and commission from Abrechnungsbericht V2 txt", () => {
    const report = parseAmazonSettlementReport(txt)
    assert.ok(report)
    assert.equal(report.periodFrom, "2026-11-28")
    assert.equal(report.periodTo, "2026-12-12")
    assert.equal(report.payoutDate, "2026-12-14")
    assert.equal(report.payoutAmount, 2985.69)
    assert.equal(report.commission, 4.12)
    assert.equal(report.ads, 58.71)
    assert.equal(report.fba, 4.53)
    assert.equal(report.column, "printen")
    assert.equal(isAmazonSettlementReport(new TextEncoder().encode(txt)), true)
    assert.equal(documentFile(new TextEncoder().encode(txt))?.ext, "txt")
  })

  it("reads the same payout from the settlement xml", () => {
    const report = parseAmazonSettlementReport(xml)
    assert.ok(report)
    assert.equal(report.periodFrom, "2026-11-28")
    assert.equal(report.periodTo, "2026-12-12")
    assert.equal(report.payoutDate, "2026-12-14")
    assert.equal(report.payoutAmount, 2985.69)
    assert.equal(report.commission, 4.12)
    assert.equal(report.ads, 58.71)
    assert.equal(report.fba, 4.53)
    assert.equal(report.column, "printen")
    assert.equal(documentFile(new TextEncoder().encode(xml))?.ext, "xml")
  })

  it("does not hardcode Printen and leaves the column empty when goods are mixed or unknown", () => {
    assert.equal(amazonSettlementColumn("Aachener Printen Spekulatius"), "printen")
    assert.equal(amazonSettlementColumn("Brötchen Baguette"), "lieferung")
    assert.equal(amazonSettlementColumn("Gartenarbeit Hecke"), "garten")
    assert.equal(amazonSettlementColumn("Printen und Brötchen"), null)
    assert.equal(amazonSettlementColumn("Unbekannt"), null)
    const rows = amazonSettlementRows(parseAmazonSettlementReport(txt)!)
    assert.deepEqual(rows.map((row) => row.category), ["payout", "gebuehr", "werbung", "fba"])
  })

  it("keeps payout 2985.69 as its own xml row and matches it to the Revolut Auszug line by amount and date", () => {
    const rows = amazonSettlementRows(parseAmazonSettlementReport(xml)!)
    assert.equal(rows.some((row) => row.category === "payout" && row.gross === 2985.69 && row.date === "2026-12-14"), true)
    assert.deepEqual(
      rows.filter((row) => [2985.69, 4.12, 58.71].includes(row.gross)).map((row) => row.gross),
      [2985.69, 4.12, 58.71],
    )
    const matches = matchAmazonSettlementAuszug(
      rows,
      [
        { id: "printen-2026-12-14-payout", date: "2026-12-14", amount: 2985.69, signed: 2985.69, column: "printen" },
        { id: "printen-2026-12-14-dhl", date: "2026-12-14", amount: 22.18, signed: -22.18, column: "printen" },
      ],
      "printen",
    )
    assert.equal(matches.find((row) => row.gross === 2985.69)?.matched, true)
    assert.equal(matches.find((row) => row.gross === 2985.69)?.lineId, "printen-2026-12-14-payout")
    assert.equal(matches.find((row) => row.gross === 4.12)?.matched, false)
    assert.equal(matches.find((row) => row.gross === 58.71)?.matched, false)
    assert.equal(matches.find((row) => row.gross === 2985.69)?.matched, true)
  })

  it("puts settlement expenses into the Printen Auszug as Amazon rows and matches each receipt to that date", () => {
    const report = parseAmazonSettlementReport(xml)!
    const receipts = amazonSettlementRows(report).map((row, index) => ({
      id: `receipt-${index + 1}`,
      date: row.date,
      dateRecognized: true,
      category: row.category,
      gross: row.gross,
      seller: row.seller,
      column: "printen",
      invoiceNumber: row.invoiceNumber,
      fileName: "50101020799.xml",
    }))
    const bank = [
      { id: "printen-2026-12-14-payout", date: "2026-12-14", amount: 2985.69, signed: 2985.69, direction: "in" as const, counterparty: "Zahlung von AMAZON PAYMENTS EUROPE S.C.A.", purpose: "", column: "printen" as const, bank: "revolut" as const },
    ]
    const lines = withAmazonSettlementAuszugLines(bank, receipts)
    const expenses = lines.filter((line) => line.signed < 0)
    assert.deepEqual(expenses.map((line) => [line.purpose, line.signed, line.date]), [
      ["Amazon Gebühren", -4.12, "2026-12-14"],
      ["Amazon Werbung", -58.71, "2026-12-14"],
      ["Amazon FBA", -4.53, "2026-12-14"],
    ])
    assert.equal(expenses.every((line) => auszugBankTone(line) === "amazon"), true)
    assert.equal(lines.filter((line) => line.signed === 2985.69).length, 1)
    const matched = matchAuszug(lines, receipts)
    for (const receipt of receipts) {
      const row = matched.receipts.find((item) => item.receiptId === receipt.id)
      assert.equal(row?.status, "matched")
      assert.match(row?.note ?? "", /Совпадает с проводкой 14\.12\.2026/)
    }
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(page, /withAmazonSettlementAuszugLines\(auszugLines, receipts\)/)
    assert.equal(page.includes("Amazon: выплата и удержанные расходы"), false)
  })

  it("books Amazon commission, ads and FBA from the settlement xml as separate Printen expenses", () => {
    const report = parseAmazonSettlementReport(xml)!
    const rows = amazonSettlementRows(report)
    const receipts = rows.map((row) => ({
      date: row.date,
      category: row.category,
      gross: row.gross,
      column: "printen",
      invoiceNumber: row.invoiceNumber,
      fileName: "50101020799.xml",
    }))
    const books = amazonSettlementExpenseBooks(receipts)
    assert.deepEqual(
      books.map((row) => [row.party, row.amount, row.sort, row.fileName]),
      [
        ["Комиссия Amazon", 4.12, "2026-12-14", "50101020799.xml"],
        ["Реклама Amazon", 58.71, "2026-12-14", "50101020799.xml"],
        ["FBA", 4.53, "2026-12-14", "50101020799.xml"],
      ],
    )
    assert.equal(books.some((row) => row.amount === 2985.69), false)
    assert.equal(books.every((row) => row.invoiceNumber.startsWith("AMZSET-") && row.invoiceNumber.includes(report.settlementId)), true)
    const shown = financeReport(books, periodYear(2026))
    assert.deepEqual(
      shown.expenses.map((line) => [line.category, Math.round((line.net + line.vat) * 100) / 100]).sort(),
      [
        ["Amazon-FBA", 4.53],
        ["Amazon-Gebühren", 4.12],
        ["Amazon-Werbung", 58.71],
      ],
    )
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(page, /amazonSettlementExpenseBooks\(storedReceipts, printen\)/)
    assert.match(page, /withAmazonSettlementAuszugLines/)
    assert.match(actions, /saveAmazonCsvReceipts/)
    assert.match(actions, /amazonSettlementRows\(report\)/)
    assert.match(actions, /withAmazonSettlementAuszugLines/)
  })

  it("books the downloaded settlement expenses 663.61, 58.71 and 4.53 when the xml is in Downloads", () => {
    const xmlPath = "/Users/kristinaesaulko/Downloads/50101020799.xml"
    if (!existsSync(xmlPath)) return
    const report = parseAmazonSettlementReport(readFileSync(xmlPath, "utf8"))
    assert.ok(report)
    const books = amazonSettlementExpenseBooks(
      amazonSettlementRows(report).map((row) => ({
        date: row.date,
        category: row.category,
        gross: row.gross,
        column: "printen",
        invoiceNumber: row.invoiceNumber,
        fileName: "50101020799.xml",
      })),
    )
    assert.deepEqual(
      books.map((row) => [row.party, row.amount]),
      [
        ["Комиссия Amazon", 663.61],
        ["Реклама Amazon", 58.71],
        ["FBA", 4.53],
      ],
    )
    assert.equal(books.every((row) => row.fileName === "50101020799.xml"), true)
    const savedShape = amazonSettlementExpenseBooks(
      amazonSettlementRows(report).map((row) => ({
        date: row.date,
        category: row.category,
        gross: row.gross,
        column: "printen",
        invoiceNumber: row.invoiceNumber,
        fileName: "50101020799 (1).xml",
      })),
    )
    assert.deepEqual(savedShape.map((row) => row.amount), [663.61, 58.71, 4.53])
  })

  it("reads the downloaded December settlement files when they are in Downloads", () => {
    const txtPath = "/Users/kristinaesaulko/Downloads/50099020799.txt"
    const xmlPath = "/Users/kristinaesaulko/Downloads/50101020799.xml"
    if (!existsSync(txtPath) || !existsSync(xmlPath)) return
    const fromTxt = parseAmazonSettlementReport(readFileSync(txtPath, "utf8"))
    const fromXml = parseAmazonSettlementReport(readFileSync(xmlPath, "utf8"))
    assert.ok(fromTxt)
    assert.ok(fromXml)
    assert.equal(fromTxt.payoutAmount, 2985.69)
    assert.equal(fromXml.payoutAmount, 2985.69)
    assert.equal(fromTxt.payoutDate, "2026-12-14")
    assert.equal(fromXml.payoutDate, "2026-12-14")
    assert.equal(fromTxt.periodFrom, "2026-11-28")
    assert.equal(fromXml.periodTo, "2026-12-12")
    assert.equal(fromTxt.commission, fromXml.commission)
    assert.equal(fromTxt.commission, 663.61)
    assert.equal(fromTxt.column, "printen")
    assert.equal(fromXml.column, "printen")
  })

  it("wires settlement upload into every Finanzbericht column and the paperclip", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const paperclip = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const auszug = readFileSync(new URL("./finance-auszug.ts", import.meta.url), "utf8")
    assert.match(inbox, /\.txt/)
    assert.match(inbox, /\.xml/)
    assert.match(inbox, /amazonSettlement/)
    assert.match(inbox, /name="amazonColumn"/)
    assert.match(inbox, /Brötli Printen/)
    assert.match(inbox, /Gartenarbeit/)
    assert.match(inbox, /Brötli/)
    assert.match(actions, /parseAmazonSettlementReport/)
    assert.match(actions, /amazonColumn/)
    assert.match(actions, /matchAmazonSettlementAuszug/)
    assert.match(inbox, /data-amazon-settlement-matches/)
    assert.match(inbox, /auszugLineIds/)
    assert.match(paperclip, /\.txt/)
    assert.match(paperclip, /\.xml/)
    assert.equal(auszug.includes("parseAmazonSettlementReport"), false)
  })
})
