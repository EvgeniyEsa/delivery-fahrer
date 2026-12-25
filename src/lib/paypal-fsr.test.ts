import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { financeAmazonResult } from "./finance-amazon.ts"
import { detectFinanceBank } from "./finance-bank.ts"
import { decodeAuszugBytes, parseAuszug } from "./finance-auszug.ts"

const report = readFileSync(new URL("./fixtures/paypal-fsr.csv", import.meta.url), "utf8")

describe("PayPal Kontobericht", () => {
  it("reads a PayPal financial summary as dated bookings", () => {
    const lines = parseAuszug(report)
    assert.equal(detectFinanceBank(report, "FSR-20261001-20261225.CSV"), "paypal")
    assert.deepEqual(
      lines.map((line) => [line.date, line.purpose, line.signed]),
      [
        ["2026-12-25", "Erhaltene Zahlungen", 2957.94],
        ["2026-12-25", "Gesendete Rückzahlungen", -369.46],
        ["2026-12-25", "Transaktionsgebühren", -151.11],
        ["2026-12-25", "Zurückgezahlte Gebühren", 11.04],
        ["2026-12-25", "Einzahlungen auf PayPal-Konto", 61.97],
        ["2026-12-25", "Abbuchungen von PayPal-Konto", -1635.24],
        ["2026-12-25", "Gesendete Online-Zahlungen", -1063.84],
        ["2026-12-25", "Erhaltene Rückzahlungen", 199],
        ["2026-12-25", "Andere", -199],
        ["2026-12-25", "Andere", 199],
      ],
    )
    assert.equal(lines.some((line) => line.purpose === "Umsatz" || line.purpose === "Gebühren" || line.purpose === "Gesamtguthaben"), false)
    assert.equal(lines.find((line) => line.purpose === "Einzahlungen auf PayPal-Konto")?.investment, true)
    const uploaded = parseAuszug(decodeAuszugBytes(new TextEncoder().encode(report)))
    assert.equal(uploaded.length, lines.length)
    assert.equal(uploaded[0]?.signed, 2957.94)
  })

  it("keeps a monthly PayPal report inside that month", () => {
    const january = report
      .replace("1. Okt. 2026 an 25. Dez. 2026", "1. Jan. 2026 an 31. Jan. 2026")
      .replace("2.957,94", "4.485,49")
    const lines = parseAuszug(january)
    assert.equal(lines[0]?.date, "2026-01-31")
    assert.equal(lines[0]?.signed, 4485.49)
  })

  it("counts PayPal sales and fees, and leaves PayPal bank transfers out of income and expenses", () => {
    const lines = parseAuszug(report).map((line) => ({ ...line, column: "lieferung" as const, bank: "paypal" as const }))
    const result = financeAmazonResult({ year: 2026, quarter: 4, orders: [], lines })
    assert.equal(result.lieferungIncome, 3215.87)
    assert.equal(result.expenses, 1632.3)
    assert.equal(result.columns.lieferung, 1632.3)
  })
})
