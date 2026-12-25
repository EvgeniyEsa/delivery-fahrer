import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { readFileSync } from "node:fs"

import { guessReceipt, isReceiptCategory, RECEIPT_LABELS, receiptCheck, receiptRecordDate, receiptVat, sortReceipts, uploadDay, vorsteuerFromPapers } from "./receipt-sort.ts"

describe("receipt category", () => {
  it("reads a gas station receipt as fuel", () => {
    const guess = guessReceipt("Aral Tankstelle\nDiesel\nSumme: 64,20 €\n12.03.2026")
    assert.equal(guess.sure, true)
    assert.equal(guess.category, "fuel")
    assert.equal(guess.seller, "Aral")
    assert.equal(guess.amount, 64.2)
    assert.equal(guess.date, "2026-03-12")
  })

  it("reads a bakery invoice date written as day, month and short year", () => {
    const guess = guessReceipt("RECHNUNG Kunde Nr: 40000237\nNr: 202/6172/93777 Datum: 30/11/26\nWarenwert 901,00\nZu zahlen 901,00")
    assert.equal(guess.date, "2026-11-30")
    assert.equal(guess.amount, 901)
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

  it("reads a Printen document as Printen and does not treat a bakery name as Printen", () => {
    assert.equal(guessReceipt("Heidbüchel\nPrinten\nSumme: 80,00").category, "printen")
    assert.equal(guessReceipt("Amazon Bestellung\nSumme: 20,00").category, "printen")
    assert.equal(guessReceipt("Bäckerei Moss GmbH\nBrötchen\nRechnungsbetrag: 153,84").category, "broetli")
    assert.equal(guessReceipt("Bäckerei Moss GmbH\nRechnung\nRechnungsbetrag: 179,47").category, null)
  })

  it("reads a packaging license, a DHL invoice and an Amazon fee as their own categories", () => {
    const license = guessReceipt("lizenzero\nVerpackungslizenz\nGesamtkosten: 46,41\n27.11.2026")
    assert.equal(license.sure, true)
    assert.equal(license.category, "lizenz")
    assert.equal(license.amount, 46.41)
    assert.equal(guessReceipt("DHL Deutsche Post\nRechnungsbetrag: 11,90").category, "versand")
    const dhlTotal = guessReceipt("Deutsche Post AG\nGesamtsumme Netto 60,90 €\nUmsatzsteuer 0 % 0,00 €\nGesamtsumme Brutto 60,90 €\nDer Betrag von 60,90 € wird belastet.\nRechnungsdatum 23.12.2026")
    assert.equal(dhlTotal.category, "versand")
    assert.equal(dhlTotal.seller, "DHL")
    assert.equal(dhlTotal.amount, 60.9)
    assert.equal(dhlTotal.date, "2026-12-23")
    assert.equal(guessReceipt("Deutsche Post AG\nGesamtsumme Netto 51,18 €\nGesamtsumme Brutto 60,90 €").amount, 60.9)
    const coupon = guessReceipt("Deutsche Post AG\nDHL Online Frankierung\n2 kg - Paket 6,19 €\nCoupon eingelöst -6,19 €\nRechnungsbetrag: 0,00 €\nDie Bezahlung von 0,00 € ist bereits erfolgt.\n16.12.2026")
    assert.equal(coupon.category, "versand")
    assert.equal(coupon.seller, "DHL")
    assert.equal(coupon.amount, 0)
    assert.equal(coupon.date, "2026-12-16")
    const paket = guessReceipt(
      [
        "DHL Paket GmbH",
        "Rechnung",
        "Rechnungsdatum: 30.11.2026",
        "Rechnungsbetrag (ohne Umsatzsteuer) 7,95 EUR",
        "Umsatzsteuer (C1) 19% von 7,95 EUR 1,51 EUR",
        "Rechnungsbetrag (inklusive Umsatzsteuer) 9,46 EUR",
        "Monatspauschale Tarif S 1 C1 7,95",
        "Rechnungsbetrag (ohne Umsatzsteuer): 7,95",
      ].join("\n"),
    )
    assert.equal(paket.category, "versand")
    assert.equal(paket.seller, "DHL")
    assert.equal(paket.amount, 9.46)
    assert.equal(paket.date, "2026-11-30")
    assert.deepEqual(receiptVat(paket.amount ?? 0, "versand"), { rate: 19, net: 7.95, vat: 1.51, counted: true })
    assert.equal(guessReceipt("Amazon Verkaufsgebühr\nSumme: 20,00").category, "gebuehr")
    assert.equal(guessReceipt("Verpackung\nFolding Box\nSumme: 226,60").category, "verpackung")
    assert.equal(guessReceipt("Kräuterprinten\nMandel-Nougat\n2er Holzkiste\nSumme: 160,79").category, "printen")
    assert.equal(guessReceipt("SPEKULATIUS 200 GR BEUTEL\nSPEKULATIUS MANDEL\nZu zahlen 273,76").category, "printen")
  })

  it("asks when Amazon and advertising both appear", () => {
    const guess = guessReceipt("Amazon\nWerbung\nSumme: 50,00")
    assert.equal(guess.sure, false)
    assert.equal(guess.category, null)
    assert.deepEqual(guess.signals, ["ads", "werbung"])
  })

  it("reads a bun receipt as Brötli and asks when the receipt has no known words", () => {
    const buns = guessReceipt("Bäckerei Müller\nBrötchen\nSumme: 12,00\n02.02.2026")
    assert.equal(buns.sure, true)
    assert.equal(buns.category, "broetli")
    assert.equal(buns.amount, 12)
    const guess = guessReceipt("Bäckerei Müller\nKuchen\nSumme: 12,00\n02.02.2026")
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

  it("lets the Printen receipt form choose Lizenz and the other Printen expenses", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /printen: \["printen", "lizenz", "versand", "verpackung", "gebuehr", "werbung", "fba"\]/)
    assert.equal(isReceiptCategory("fba"), true)
    assert.equal(isReceiptCategory("payout"), true)
    assert.equal(isReceiptCategory("amazon_sale"), true)
    assert.match(inbox, /lieferung: \["fuel", "ads", "broetli", "software", "other"\]/)
    assert.equal(isReceiptCategory("software"), true)
    assert.equal(RECEIPT_LABELS.software, "Софт")
    assert.match(inbox, /Mehrwertsteuer по загруженным чекам/)
    assert.equal(inbox.includes("DATEV, Kz 66"), false)
    assert.equal(inbox.includes("Разница:"), false)
    assert.match(inbox, /name="vatRate"/)
    assert.match(inbox, /0%/)
    assert.match(inbox, /7%/)
    assert.match(inbox, /19%/)
    assert.equal(inbox.includes('category === "software"'), false)
    assert.match(inbox, /RECEIPT_LABELS/)
    assert.equal(inbox.includes('printen: ["printen"]'), false)
    assert.equal(isReceiptCategory("lizenz"), true)
    assert.equal(isReceiptCategory("versand"), true)
    assert.equal(isReceiptCategory(undefined), false)
    const store = readFileSync(new URL("./receipt-store.ts", import.meta.url), "utf8")
    assert.match(store, /isReceiptCategory\(row\.category\)/)
  })

  it("does not treat a bare total as a category", () => {
    const guess = guessReceipt("Total: 15,00\nStar Markt")
    assert.equal(guess.category, null)
    assert.equal(guess.sure, false)
  })

  it("reads a German thousands amount on a Gartenarbeit invoice as 2000.99", () => {
    const guess = guessReceipt(
      [
        "Rechnung",
        "Gesamtbetrag (netto) 1.681,50 EUR",
        "319,49",
        "Gesamtbetrag (brutto) 2.000,99 EUR",
        "29.10.2026",
        "Gartenarbeit 88,5 Std 19 EUR 1.681,50 EUR",
        "USt. 19%",
      ].join("\n"),
    )
    assert.equal(guess.amount, 2000.99)
    assert.equal(guess.date, "2026-10-29")
  })

  it("reads the baker invoice total written with a euro sign", () => {
    const guess = guessReceipt("Brötli Lieferdienst\nRechnungsnummer: 3023 23.11.2026\nRechnungsbetrag € 513,08")
    assert.equal(guess.amount, 513.08)
    assert.equal(guess.date, "2026-11-23")
  })

  it("takes the payable invoice amount when the page also prints a higher Summe", () => {
    const guess = guessReceipt(
      [
        "Bäckerei Moss GmbH",
        "Rechnung",
        "Summe: 318,19 43,6 129,66€",
        "Der Rechnungsbetrag von 179,47 € wird abgebucht",
        "Rechnungsbetrag: 179,47 €",
        "10.12.2026",
      ].join("\n"),
    )
    assert.equal(guess.seller, "Moss")
    assert.equal(guess.category, null)
    assert.equal(guess.amount, 179.47)
    assert.equal(guess.date, "2026-12-10")
  })

  it("reads an X software invoice as software without inventing VAT", () => {
    const guess = guessReceipt("X Subscription Corp.\nInvoice\nTotal in EUR €115.50\nInvoice date Nov 28, 2026")
    assert.equal(guess.category, "software")
    assert.equal(guess.sure, true)
    assert.equal(guess.amount, 115.5)
    assert.equal(guess.date, "2026-11-28")
    assert.deepEqual(receiptVat(guess.amount ?? 0, "software"), { rate: 0, net: 115.5, vat: 0, counted: false })
  })

  it("reads an English subscription invoice total and invoice date", () => {
    const guess = guessReceipt(
      [
        "X Subscription Corp.",
        "Invoice",
        "Invoice reference: TESTREF123",
        "Subscription Ultra (monthly)",
        "Renews on Dec 28, 2026",
        "Billing period Nov 28, 2026 – Dec 28, 2026",
        "Invoice date Nov 28, 2026",
        "Subtotal in EUR €115.50",
        "Total in EUR €115.50",
        "Paid in full on Nov 28, 2026.",
      ].join("\n"),
    )
    assert.equal(guess.seller, "X Subscription Corp.")
    assert.equal(guess.amount, 115.5)
    assert.equal(guess.date, "2026-11-28")
  })

  it("does not take Brötli Lieferdienst as the seller", () => {
    const guess = guessReceipt("Brötli Lieferdienst\nWolferskaul 4\n52078 Aachen\nRechnungsbetrag € 513,08")
    assert.equal(guess.seller.includes("Brötli"), false)
    assert.equal(guess.seller.includes("Lieferdienst"), false)
  })

  it("names Heidbüchel on a baker invoice that only prints the buyer", () => {
    const guess = guessReceipt(
      [
        "Brötli Lieferdienst",
        "Wolferskaul 4",
        "52078 Aachen",
        "Rechnungsnummer: 3023 23.11.2026",
        "Verrechnete Lieferungen 16.11.2026 bis 23.11.2026 Kunden-Nr. 10018",
        "105 Brötchen 0001 0,50 35 % 34,12",
        "Rechnungsbetrag € 513,08",
      ].join("\n"),
    )
    assert.equal(guess.seller, "Heidbüchel")
    assert.equal(guess.category, "broetli")
    assert.equal(guess.amount, 513.08)
    assert.equal(guess.date, "2026-11-23")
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

  it("puts the last uploaded receipt first, even when its date is older", () => {
    const sorted = sortReceipts([
      { date: "2026-12-17", savedAt: "2026-12-17T02:00:00.000Z" },
      { date: "2026-03-12", savedAt: "2026-12-23T21:10:00.000Z" },
      { date: "2026-11-30", savedAt: "2026-12-20T01:00:00.000Z" },
      { date: "2026-12-01" },
    ])
    assert.deepEqual(
      sorted.map((row) => `${row.date} ${row.savedAt ?? ""}`),
      [
        "2026-03-12 2026-12-23T21:10:00.000Z",
        "2026-11-30 2026-12-20T01:00:00.000Z",
        "2026-12-17 2026-12-17T02:00:00.000Z",
        "2026-12-01 ",
      ],
    )
  })

  it("takes the upload day in Berlin", () => {
    assert.equal(uploadDay(new Date("2026-12-17T23:30:00Z")), "2026-12-18")
    assert.equal(uploadDay(new Date("2026-12-16T23:30:00Z")), "2026-12-17")
  })
})

describe("receipt vat check", () => {
  it("counts 7 percent for Lieferung and Printen receipts, and 19 for Gartenarbeit", () => {
    assert.deepEqual(receiptVat(107, "fuel"), { rate: 7, net: 100, vat: 7, counted: true })
    assert.deepEqual(receiptVat(10.7, "ads"), { rate: 7, net: 10, vat: 0.7, counted: true })
    assert.deepEqual(receiptVat(107, "other"), { rate: 7, net: 100, vat: 7, counted: true })
    assert.deepEqual(receiptVat(119, "garten"), { rate: 19, net: 100, vat: 19, counted: true })
    assert.deepEqual(receiptVat(107, "printen"), { rate: 7, net: 100, vat: 7, counted: true })
    assert.deepEqual(receiptVat(107, "broetli"), { rate: 7, net: 100, vat: 7, counted: true })
    assert.deepEqual(receiptVat(46.41, "lizenz"), { rate: 19, net: 39, vat: 7.41, counted: true })
    assert.deepEqual(receiptVat(115.5, "software"), { rate: 0, net: 115.5, vat: 0, counted: false })
    assert.deepEqual(receiptVat(107, "broetli", 0), { rate: 0, net: 107, vat: 0, counted: false })
    assert.deepEqual(receiptVat(107, "other", 7), { rate: 7, net: 100, vat: 7, counted: true })
    assert.deepEqual(receiptVat(119, "software", 19), { rate: 19, net: 100, vat: 19, counted: true })
    assert.equal(receiptVat(119, "versand").rate, 19)
    assert.equal(receiptVat(119, "verpackung").rate, 19)
    assert.equal(receiptVat(119, "gebuehr").rate, 19)
    assert.equal(receiptVat(119, "werbung").rate, 19)
    assert.equal(receiptVat(119, "printen").rate === 0, false)
    assert.equal(receiptVat(119, "fuel").rate === 19, false)
    assert.equal(receiptVat(107, "garten").rate === 7, false)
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
