import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  parseBillExpense,
  parseDhlExpense,
  parseExpenseDocument,
  parsePurchaseDocument,
  samePrintenExpense,
} from "./printen-invoice.ts"
import { invoiceRowsFromPdf } from "./printen-invoice-pdf.ts"
import { guessReceipt } from "./receipt-sort.ts"

const AMAZON_SEPTEMBER = [
  "RECHNUNG",
  "Rechnungsdatum: 30/09/2026",
  "Rechnungszeitraum: 01/09/2026 to 30/09/2026",
  "Rechnungsnummer: DE-AEU-2026-2179803",
  "Dienstleistung USt.% USt. Gesamtsumme",
  "(Ohne USt.)",
  "Gebühren für Verkaufen bei Amazon EUR 39.00 19.00% EUR 7.41 EUR 46.41",
  "Gesamtsumme EUR 39.00 EUR 7.41 EUR 46.41",
  "Amazon.de - Amazon EU S.à r.l.",
]

const LEDGER_SEPTEMBER = {
  id: "e09",
  kind: "expense",
  party: "Комиссия Amazon",
  sort: "2026-09-30",
  amount: 46.41,
  documentId: null as string | null,
}

describe("amazon fee invoice", () => {
  it("reads Gesamtsumme 46.41 and the September invoice number", () => {
    const bill = parseBillExpense(AMAZON_SEPTEMBER)
    assert.equal(bill.ok, true)
    if (!bill.ok) return
    assert.equal(bill.expense.amount, 46.41)
    assert.equal(bill.expense.date, "2026-09-30")
    assert.equal(bill.expense.party, "Комиссия Amazon")
    assert.equal(bill.expense.item, "Счёт DE-AEU-2026-2179803")
  })

  it("does not take Rechnungsdatum as the invoice number", () => {
    const bill = parseBillExpense(AMAZON_SEPTEMBER)
    assert.equal(bill.ok, true)
    if (!bill.ok) return
    assert.equal(bill.expense.item.includes("Rechnungsdatum"), false)
    assert.match(bill.expense.item, /DE-AEU-2026-2179803/)
  })

  it("reads the total from Summe, Total or Betrag when Gesamtsumme is missing", () => {
    const summe = parseBillExpense([
      "Amazon Gebühren",
      "Rechnungsdatum: 30/09/2026",
      "Rechnungsnummer: DE-AEU-2026-2179803",
      "Summe 46,41 €",
    ])
    const total = parseBillExpense([
      "Amazon seller fee",
      "Invoice date: 30/09/2026",
      "Invoice number: DE-AEU-2026-2179803",
      "Total EUR 46.41",
    ])
    const betrag = parseBillExpense([
      "Amazon Gebühren",
      "Rechnungsdatum: 30.09.2026",
      "Rechnungsnummer: DE-AEU-2026-2179803",
      "Betrag 46,41 €",
    ])
    assert.equal(summe.ok && summe.expense.amount, 46.41)
    assert.equal(total.ok && total.expense.amount, 46.41)
    assert.equal(betrag.ok && betrag.expense.amount, 46.41)
  })

  it("reads the gross next to VAT 19% when the total label is missing", () => {
    const bill = parseBillExpense([
      "RECHNUNG",
      "Rechnungsdatum: 30/09/2026",
      "Rechnungsnummer: DE-AEU-2026-2179803",
      "Gebühren für Verkaufen bei Amazon EUR 39.00 19.00% EUR 7.41 EUR 46.41",
    ])
    assert.equal(bill.ok, true)
    if (!bill.ok) return
    assert.equal(bill.expense.amount, 46.41)
  })

  it("keeps Rechnungsbetrag when that label is present", () => {
    const bill = parseBillExpense([
      "Rechnung",
      "Datum: 23.11.2026",
      "Rechnungsnummer: 3023",
      "Summe 10,00 €",
      "Rechnungsbetrag € 513,08",
    ])
    assert.equal(bill.ok, true)
    if (!bill.ok) return
    assert.equal(bill.expense.amount, 513.08)
    assert.equal(bill.expense.item, "Счёт 3023")
  })

  it("still fails when the bill has a date and no total", () => {
    const bill = parseBillExpense(["Rechnung", "Rechnungsdatum: 30/09/2026", "Amazon Gebühren"])
    assert.deepEqual(bill, { ok: false, error: "В счёте нет итоговой суммы." })
  })

  it("does not treat the Amazon fee invoice as a bakery purchase", () => {
    assert.equal(parseExpenseDocument(AMAZON_SEPTEMBER).ok, false)
    assert.equal(parseDhlExpense(AMAZON_SEPTEMBER, "DE-AEU-2026-2179803.pdf"), null)
    const purchase = parsePurchaseDocument(AMAZON_SEPTEMBER, [], 2026, [])
    assert.equal(purchase.ok, false)
  })

  it("matches the existing 30.09 Amazon row so the PDF can attach", () => {
    const bill = parseBillExpense(AMAZON_SEPTEMBER)
    assert.equal(bill.ok, true)
    if (!bill.ok) return
    assert.equal(samePrintenExpense(LEDGER_SEPTEMBER, bill.expense), true)
    assert.equal(LEDGER_SEPTEMBER.documentId, null)
    assert.equal(
      samePrintenExpense({ ...LEDGER_SEPTEMBER, sort: "2026-08-31" }, bill.expense),
      false,
    )
    assert.equal(
      samePrintenExpense({ ...LEDGER_SEPTEMBER, amount: 46.4 }, bill.expense),
      false,
    )
  })
})

describe("dhl deutsche post pdf", () => {
  it("reads Gesamtsumme Brutto 60.90 from the December DHL invoice", async () => {
    const file = "/Users/kristinaesaulko/Downloads/DOF-2612202YMCTSUH4RWR-0062278556.pdf"
    if (!existsSync(file)) {
      assert.fail("December DHL PDF is missing from Downloads")
    }
    const rows = await invoiceRowsFromPdf(new Uint8Array(readFileSync(file)))
    assert.equal(rows.some((row) => row.includes("Gesamtsumme Brutto") && row.includes("60,90")), true)
    const shipping = parseDhlExpense(rows, "DOF-2612202YMCTSUH4RWR-0062278556.pdf")
    assert.equal(shipping?.ok, true)
    if (!shipping || !shipping.ok) return
    assert.equal(shipping.expense.amount, 60.9)
    assert.equal(shipping.expense.date, "2026-12-23")
    assert.equal(shipping.expense.party, "DHL")
    assert.equal(shipping.expense.item, "Отправка DHL DOF-2612202YMCTSUH4RWR-0062278556")
    const receipt = guessReceipt(rows.join("\n"))
    assert.equal(receipt.category, "versand")
    assert.equal(receipt.seller, "DHL")
    assert.equal(receipt.amount, 60.9)
    assert.equal(receipt.date, "2026-12-23")
  })

  it("reads Rechnungsbetrag 0.00 from a coupon DHL invoice instead of the parcel price", async () => {
    const file = "/Users/kristinaesaulko/Downloads/DOF-261223HT4P2BWSPD4D-0062278342.pdf"
    if (!existsSync(file)) {
      assert.fail("Coupon DHL PDF is missing")
    }
    const rows = await invoiceRowsFromPdf(new Uint8Array(readFileSync(file)))
    assert.equal(rows.some((row) => row.includes("Rechnungsbetrag") && row.includes("0,00")), true)
    const shipping = parseDhlExpense(rows, "DOF-261223HT4P2BWSPD4D-0062278342.pdf")
    assert.equal(shipping?.ok, true)
    if (!shipping || !shipping.ok) return
    assert.equal(shipping.expense.amount, 0)
    assert.equal(shipping.expense.date, "2026-12-23")
    assert.equal(shipping.expense.party, "DHL")
    assert.equal(shipping.expense.item, "Отправка DHL DOF-261223HT4P2BWSPD4D-0062278342")
    const receipt = guessReceipt(rows.join("\n"))
    assert.equal(receipt.category, "versand")
    assert.equal(receipt.seller, "DHL")
    assert.equal(receipt.amount, 0)
    assert.equal(receipt.date, "2026-12-23")
  })

  it("reads the DHL Paket gross total, not the net monthly fee", async () => {
    const file = "/Users/kristinaesaulko/Downloads/1815224760 (1).pdf"
    if (!existsSync(file)) {
      assert.fail("DHL Paket PDF is missing from Downloads")
    }
    const rows = await invoiceRowsFromPdf(new Uint8Array(readFileSync(file)))
    assert.equal(rows.some((row) => row.includes("inklusive Umsatzsteuer") && row.includes("9,46")), true)
    const shipping = parseDhlExpense(rows, "1815224760 (1).pdf")
    assert.equal(shipping?.ok, true)
    if (!shipping || !shipping.ok) return
    assert.equal(shipping.expense.amount, 9.46)
    assert.equal(shipping.expense.date, "2026-11-30")
    assert.equal(shipping.expense.party, "DHL")
    assert.equal(shipping.expense.item, "Отправка DHL 1815224760")
    const receipt = guessReceipt(rows.join("\n"))
    assert.equal(receipt.category, "versand")
    assert.equal(receipt.seller, "DHL")
    assert.equal(receipt.amount, 9.46)
    assert.equal(receipt.date, "2026-11-30")
  })
})

describe("amazon fee pdf", () => {
  it("reads 46.41 and DE-AEU-2026-2179803 from the September PDF", async () => {
    const file = "/Users/kristinaesaulko/Downloads/DE-AEU-2026-2179803 (1).pdf"
    if (!existsSync(file)) {
      assert.fail("September Amazon PDF is missing from Downloads")
    }
    const rows = await invoiceRowsFromPdf(new Uint8Array(readFileSync(file)))
    assert.equal(rows.some((row) => row.includes("Gesamtsumme") && row.includes("46.41")), true)
    const bill = parseBillExpense(rows)
    assert.equal(bill.ok, true)
    if (!bill.ok) return
    assert.equal(bill.expense.amount, 46.41)
    assert.equal(bill.expense.date, "2026-09-30")
    assert.equal(bill.expense.party, "Комиссия Amazon")
    assert.equal(bill.expense.item, "Счёт DE-AEU-2026-2179803")
    assert.equal(samePrintenExpense(LEDGER_SEPTEMBER, bill.expense), true)
    assert.equal(parsePurchaseDocument(rows, [], 2026, []).ok, false)
  })
})

describe("dhl paket invoice text", () => {
  it("takes 9.46 inklusive Umsatzsteuer and leaves the net 7.95", () => {
    const rows = [
      "DHL Paket GmbH",
      "Rechnungsnummer: 1815224760",
      "Rechnungsdatum: 30.11.2026",
      "Rechnungsbetrag (ohne Umsatzsteuer) 7,95 EUR",
      "Umsatzsteuer (C1) 19% von 7,95 EUR 1,51 EUR",
      "Rechnungsbetrag (inklusive Umsatzsteuer) 9,46 EUR",
      "Rechnungsbetrag (ohne Umsatzsteuer): 7,95",
    ]
    const shipping = parseDhlExpense(rows, "dhl-paket.pdf")
    assert.equal(shipping?.ok, true)
    if (!shipping || !shipping.ok) return
    assert.equal(shipping.expense.amount, 9.46)
    assert.equal(shipping.expense.date, "2026-11-30")
    assert.equal(shipping.expense.item, "Отправка DHL 1815224760")
  })
})
