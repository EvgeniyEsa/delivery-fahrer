import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { guessReceipt, receiptCheck, receiptRecordDate, receiptVat, sortReceipts, uploadDay, vorsteuerFromPapers } from "./receipt-sort.ts"

describe("receipt category", () => {
  it("reads a gas station receipt as fuel", () => {
    const guess = guessReceipt("Aral Tankstelle\nDiesel\nSumme: 64,20 €\n12.03.2026")
    assert.equal(guess.sure, true)
    assert.equal(guess.category, "fuel")
    assert.equal(guess.seller, "Aral")
    assert.equal(guess.amount, 64.2)
    assert.equal(guess.date, "2026-03-12")
  })

  it("reads Shell and Esso as fuel", () => {
    assert.equal(guessReceipt("Shell Super E10\nBetrag: 40,00").category, "fuel")
    assert.equal(guessReceipt("Esso Kraftstoff\nSumme: 18,50").category, "fuel")
  })

  it("reads advertising without a Printen marker as ads", () => {
    const guess = guessReceipt("Google Ads\nRechnung\nWerbung\nRechnungsbetrag: 119,00\n01.06.2026")
    assert.equal(guess.sure, true)
    assert.equal(guess.category, "ads")
    assert.equal(guess.seller, "Google Ads")
    assert.equal(guess.amount, 119)
  })

  it("reads a bakery or Amazon document as Printen", () => {
    assert.equal(guessReceipt("Heidbüchel\nPrinten\nSumme: 80,00").category, "printen")
    assert.equal(guessReceipt("DHL Deutsche Post\nRechnungsbetrag: 11,90").category, "printen")
    assert.equal(guessReceipt("Amazon Verkaufsgebühr\nSumme: 20,00").category, "printen")
  })

  it("asks when Amazon and advertising both appear", () => {
    const guess = guessReceipt("Amazon\nWerbung\nSumme: 50,00")
    assert.equal(guess.sure, false)
    assert.equal(guess.category, null)
    assert.deepEqual(guess.signals, ["ads", "printen"])
  })

  it("asks when the receipt has no known words", () => {
    const guess = guessReceipt("Bäckerei Müller\nBrötchen\nSumme: 12,00\n02.02.2026")
    assert.equal(guess.sure, false)
    assert.equal(guess.category, null)
    assert.deepEqual(guess.signals, [])
    assert.equal(guess.amount, 12)
  })

  it("asks when a gas station receipt also names Printen", () => {
    const guess = guessReceipt("Aral Diesel\nPrinten Lieferung\nSumme: 70,00")
    assert.equal(guess.sure, false)
    assert.ok(guess.signals.includes("fuel"))
    assert.ok(guess.signals.includes("printen"))
  })

  it("does not treat a bare total as a category", () => {
    const guess = guessReceipt("Total: 15,00\nStar Markt")
    assert.equal(guess.category, null)
    assert.equal(guess.sure, false)
  })
})

describe("receipt date", () => {
  it("uses the date printed on the receipt", () => {
    assert.deepEqual(receiptRecordDate("2026-03-12", "2026-12-17"), { date: "2026-03-12", recognized: true })
  })

  it("uses the upload day when the receipt has no date", () => {
    assert.deepEqual(receiptRecordDate(null, "2026-12-17"), { date: "2026-12-17", recognized: false })
    assert.deepEqual(receiptRecordDate("12.03.2026", "2026-12-17"), { date: "2026-12-17", recognized: false })
  })

  it("sorts the list by the receipt date, newest first", () => {
    const sorted = sortReceipts([
      { date: "2026-03-12", savedAt: "2026-12-17T01:00:00.000Z" },
      { date: "2026-12-17", savedAt: "2026-12-17T02:00:00.000Z" },
      { date: "2026-03-12", savedAt: "2026-12-17T03:00:00.000Z" },
    ])
    assert.deepEqual(
      sorted.map((row) => `${row.date} ${row.savedAt}`),
      [
        "2026-12-17 2026-12-17T02:00:00.000Z",
        "2026-03-12 2026-12-17T03:00:00.000Z",
        "2026-03-12 2026-12-17T01:00:00.000Z",
      ],
    )
  })

  it("takes the upload day in Berlin", () => {
    assert.equal(uploadDay(new Date("2026-12-17T23:30:00Z")), "2026-12-18")
    assert.equal(uploadDay(new Date("2026-12-16T23:30:00Z")), "2026-12-17")
  })
})

describe("receipt vat check", () => {
  it("counts 19 percent for fuel, ads and other, and leaves Printen out", () => {
    assert.deepEqual(receiptVat(119, "fuel"), { rate: 19, net: 100, vat: 19, counted: true })
    assert.deepEqual(receiptVat(11.9, "ads"), { rate: 19, net: 10, vat: 1.9, counted: true })
    assert.deepEqual(receiptVat(119, "other"), { rate: 19, net: 100, vat: 19, counted: true })
    assert.deepEqual(receiptVat(119, "printen"), { rate: 0, net: 119, vat: 0, counted: false })
  })

  it("compares uploaded vat with DATEV and does not add it on top", () => {
    const check = receiptCheck(
      370.95,
      [
        { date: "2026-02-01", counted: true, vat: 19 },
        { date: "2026-03-01", counted: false, vat: 0 },
        { date: "2025-12-01", counted: true, vat: 50 },
      ],
      2026,
    )
    assert.deepEqual(check, { datev: 370.95, receipts: 19, gap: 351.95 })
  })

  it("reads the Vorsteuer lines already stored from DATEV", () => {
    const papers = vorsteuerFromPapers([
      { lines: [{ label: "Vorsteuer", amount: 99.86 }] },
      { lines: [{ label: "Umsatzerlöse", amount: 10 }] },
      { lines: [{ label: "Vorsteuer", amount: 0.14 }] },
    ])
    assert.deepEqual(papers, { known: true, amount: 100 })
    assert.deepEqual(vorsteuerFromPapers([{ lines: [{ label: "Umsatzerlöse", amount: 10 }] }]), {
      known: false,
      amount: 0,
    })
  })
})
