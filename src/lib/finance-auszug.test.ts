import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  AUSZUG_INVESTMENT_LABEL,
  AUSZUG_PRIVATE_LABEL,
  applyAuszugInvestment,
  applyAuszugPrivate,
  auszugAmountTone,
  AUSZUG_FLASH_MS,
  auszugDisplayDate,
  auszugShownPurpose,
  auszugDhlOrderDate,
  auszugDocumentMark,
  auszugIsInvestment,
  auszugShowsInvestmentControl,
  auszugLineSelector,
  auszugSellerMatches,
  matchAuszug,
  missingAuszugLines,
  auszugAmountQuery,
  auszugLineMatchesAmount,
  matchedAuszugLineId,
  matchedAuszugLineIdForReceipt,
  isFinanceAuszugTable,
  parseAuszug,
  preserveAuszugInvestment,
  preserveAuszugPrivate,
  collapseAuszugPaymentDupes,
  projectAuszugLines,
} from "./finance-auszug.ts"

const sparkasse = [
  '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer";"BLZ";"Betrag";"Waehrung";"Info"',
  '"DE12";"02.01.2025";"02.01.2025";"Lastschrift";"Rechnung 3023";"Heidbuechel";;;"-488,48";"EUR";"Umsatz gebucht"',
  '"DE12";"03.01.2025";"03.01.2025";"Gutschrift";"Abo Januar";"Boris Hamann";;;"46,50";"EUR";"Umsatz gebucht"',
  '"DE12";"12.03.2025";"12.03.2025";"Kartenzahlung";"Diesel";"Aral";;;"-40,00";"EUR";"Umsatz gebucht"',
].join("\n")

describe("Finanzbericht Auszug", () => {
  it("keeps bank and PayPal tables and drops order reports from a mixed ZIP", () => {
    assert.equal(isFinanceAuszugTable(sparkasse), true)
    assert.equal(isFinanceAuszugTable("Buchungstag;Betrag;Verwendungszweck\n01.12.2026;-12,50;Brot"), true)
    assert.equal(isFinanceAuszugTable("PayPal-Kontoauszug\nKontobericht von 01.12.2026 bis 31.12.2026"), true)
    assert.equal(isFinanceAuszugTable("order-id,sku,quantity,item-price\n123,ABC,1,12.50"), false)
    assert.equal(isFinanceAuszugTable("Datum;USt;Netto\n01.12.2026;1,90;10,00"), false)
  })

  it("reads a Sparkasse CSV with German dates and signed comma amounts", () => {
    const lines = parseAuszug(sparkasse)
    assert.deepEqual(
      lines.map((line) => [line.date, line.signed, line.direction, line.counterparty, line.purpose]),
      [
        ["2025-01-02", -488.48, "out", "Heidbuechel", "Rechnung 3023"],
        ["2025-01-03", 46.5, "in", "Boris Hamann", "Abo Januar"],
        ["2025-03-12", -40, "out", "Aral", "Diesel"],
      ],
    )
  })

  it("reads Commerzbank amounts with one decimal, whole euros and zero", () => {
    const csv = [
      "Buchungstag;Wertstellung;Umsatzart;Buchungstext;Betrag;Währung;IBAN Kontoinhaber;Kategorie;Sender;Empfänger;Verwendungszweck",
      "02.01.2026;02.01.2026;Lastschrift;Kartenzahlung;-53,3;EUR;;;Baecker;Baecker;Brot",
      "03.01.2026;03.01.2026;Überweisung;Gutschrift;84;EUR;;;Kunde;;Abo",
      "04.01.2026;04.01.2026;Zinsen/Entgelte;Entgelt;0;EUR;;;;;",
      "05.01.2026;05.01.2026;Lastschrift;Kartenzahlung;-1.234,5;EUR;;;Grosshandel;Grosshandel;Rechnung",
      "06.01.2026;06.01.2026;Überweisung;Gutschrift;12,5;EUR;;;Kunde;;Nachzahlung",
      "07.01.2026;07.01.2026;Lastschrift;Kartenzahlung;-12,50;EUR;;;Laden;Laden;Einkauf",
    ].join("\n")
    const lines = parseAuszug(csv)
    assert.deepEqual(
      lines.map((line) => [line.date, line.signed, line.amount]),
      [
        ["2026-01-02", -53.3, 53.3],
        ["2026-01-03", 84, 84],
        ["2026-01-04", 0, 0],
        ["2026-01-05", -1234.5, 1234.5],
        ["2026-01-06", 12.5, 12.5],
        ["2026-01-07", -12.5, 12.5],
      ],
    )
  })

  it("reads a plain CSV and a text row from a PDF", () => {
    const plain = parseAuszug("2025-03-12;-40.00;Aral;Diesel\n12.03.2025 Aral Tankstelle -40,00 EUR\n")
    assert.equal(plain[0]?.date, "2025-03-12")
    assert.equal(plain[0]?.signed, -40)
    assert.equal(plain[0]?.counterparty, "Aral")
    assert.equal(plain[1]?.date, "2025-03-12")
    assert.equal(plain[1]?.amount, 40)
    assert.equal(plain[1]?.direction, "out")
    const short = parseAuszug("12.03.2026 Baecker -53,3 EUR\n13.03.2026 Kunde 84 EUR")
    assert.equal(short[0]?.date, "2026-03-12")
    assert.equal(short[0]?.signed, -53.3)
    assert.equal(short[1]?.date, "2026-03-13")
    assert.equal(short[1]?.amount, 84)
  })

  it("does not invent bookings from a file without dates and amounts", () => {
    assert.deepEqual(parseAuszug("Kontostand\nkeine Bewegung\n"), [])
  })

  it("reads a Revolut comma CSV as date, name and amount, including broken euro signs", () => {
    const csv = [
      "Girokonten Zusammenfassungen,,,,,,,",
      "Kontonummer (IBAN),DE00,Eröffnungsdatum,25.07.2026,,,,",
      "Datum,Beschreibung,Kategorie,Geld ein-/ausgezahlt,Guthaben,Einbehaltene Steuer,Andere Steuern,Gebühren",
      '28.07.2026,Gebühr für das Kartendesign,Händler,"-3,99€","36,01€","0,00€","0,00€","3,99€"',
      '31.08.2026,Google Pay Einzahlung,Geld einzahlen,"98,66€","109,26€","0,00€","0,00€","1,34€"',
      '02.09.2026,Amazon,Händler,"-46,41€","62,85€","0,00€","0,00€","0,00€"',
    ].join("\n")
    const lines = parseAuszug(csv)
    assert.deepEqual(
      lines.map((line) => [line.date, line.counterparty, line.signed]),
      [
        ["2026-07-28", "Gebühr für das Kartendesign", -3.99],
        ["2026-08-31", "Google Pay Einzahlung", 98.66],
        ["2026-09-02", "Amazon", -46.41],
      ],
    )
    assert.equal(lines.some((line) => line.counterparty.includes("36,01")), false)
    const broken = new TextDecoder("latin1").decode(new TextEncoder().encode(csv))
    const repaired = parseAuszug(broken)
    assert.equal(repaired[0]?.counterparty, "Gebühr für das Kartendesign")
    assert.equal(repaired[0]?.signed, -3.99)
    const twice = parseAuszug(`${csv}\n02.09.2026,Amazon,Händler,"-46,41€","16,44€","0,00€","0,00€","0,00€"`)
    assert.equal(twice.filter((line) => line.counterparty === "Amazon").length, 2)
  })

  it("reads a Revolut account statement as the payment, not the account balance", () => {
    const csv = [
      "Art,Produkt,Datum des Beginns,Datum des Abschlusses,Beschreibung,Betrag,Gebühr,Währung,Status,Kontostand",
      "Kartenbezahlung,Giro,2026-11-30 6:13:01,2026-12-01 6:45:42,DHL,-28.98,0,EUR,ABGESCHLOSSEN,2175.55",
      "Kartenbezahlung,Giro,2026-11-30 20:25:38,2026-12-01 6:45:43,DHL,-75.39,0,EUR,ABGESCHLOSSEN,2100.16",
      "Kartenbezahlung,Giro,2026-11-30 7:39:51,2026-12-01 10:58:47,AliExpress,-36.94,0,EUR,ABGESCHLOSSEN,2063.22",
      "Transfer,Giro,2026-12-01 16:51:32,2026-12-01 16:51:34,To Kockartz AG,-901,0,EUR,ABGESCHLOSSEN,1162.22",
    ].join("\n")
    const lines = parseAuszug(csv)
    assert.deepEqual(
      lines.map((line) => [line.date, line.counterparty, line.signed]),
      [
        ["2026-12-01", "DHL", -28.98],
        ["2026-12-01", "DHL", -75.39],
        ["2026-12-01", "AliExpress", -36.94],
        ["2026-12-01", "To Kockartz AG", -901],
      ],
    )
    assert.equal(lines.some((line) => line.signed === 2175.55 || line.signed === 2100.16 || line.signed === 2063.22), false)
    assert.equal(lines.some((line) => line.counterparty.includes("Kontostand") || line.counterparty.includes(",")), false)
  })

  it("reads a Revolut PDF statement as payments and leaves the account balance out", () => {
    const pdf = [
      "EUR-Kontoauszug",
      "Generiert am 23.12.2026",
      "Bilanz-Zusammenfassung Von 1. Dezember 2026 bis 23. Dezember 2026",
      "Produkt Eröffnungssaldo Geldausgang Geldeingang Schlusssaldo",
      "Konto (Girokonto) 2.204,53€ 4.873,88€ 2.995,21€ 325,86€",
      "Gesamt 2.204,53€ 4.873,88€ 2.995,21€ 325,86€",
      "Datum Beschreibung Geldausgang Geldeingang Kontostand",
      "01.12.2026 DHL 28,98€ 2.175,55€",
      "03.12.2026 IPS Karton.eu 165,41€ 626,42€",
      "14.12.2026 DHL 22,18€ 66,94€",
      "14.12.2026 Zahlung von AMAZON PAYMENTS EUROPE S.C.A. 2.985,69€ 3.052,63€",
      "21.12.2026 Zahlung von EBAY S.A.R.L. 9,52€ 809,87€",
      "22.12.2026 IPS Karton.eu 295,12€ 386,76€",
      "23.12.2026 DHL 60,90€ 325,86€",
      "Kontostand 325,86€",
      "Schlusssaldo 325,86€",
    ].join("\n")
    const lines = parseAuszug(pdf)
    assert.deepEqual(
      lines.map((line) => [line.date, line.counterparty, line.signed, line.direction]),
      [
        ["2026-12-01", "DHL", -28.98, "out"],
        ["2026-12-03", "IPS Karton.eu", -165.41, "out"],
        ["2026-12-14", "DHL", -22.18, "out"],
        ["2026-12-14", "Zahlung von AMAZON PAYMENTS EUROPE S.C.A.", 2985.69, "in"],
        ["2026-12-21", "Zahlung von EBAY S.A.R.L.", 9.52, "in"],
        ["2026-12-22", "IPS Karton.eu", -295.12, "out"],
        ["2026-12-23", "DHL", -60.9, "out"],
      ],
    )
    assert.equal(lines.some((line) => [2175.55, 626.42, 66.94, 3052.63, 809.87, 386.76, 325.86, 23.12, 2204.53].includes(line.amount)), false)
    assert.equal(lines.some((line) => /generiert|kontostand|schlusssaldo|girokonto/i.test(line.counterparty)), false)
    assert.equal(parseAuszug("Kontostand 325,86€\nSaldo 1.162,22 EUR\n").length, 0)
  })

  it("keeps the Revolut PDF reference on the booking and leaves it out of the CSV", () => {
    const pdf = [
      "Datum Beschreibung Geldausgang Geldeingang Kontostand",
      "16.12.2026 To Karl-Heinz Heidbuechel 746,38€ 2.111,17€",
      "Referenz: Rechnungsnummer: 3040",
      "An: Karl-Heinz Heidbuechel, DE00",
      "17.12.2026 DHL 60,90€ 2.050,27€",
    ].join("\n")
    const lines = parseAuszug(pdf)
    assert.equal(lines.length, 2)
    assert.equal(lines[0]?.counterparty, "To Karl-Heinz Heidbuechel")
    assert.equal(lines[0]?.signed, -746.38)
    assert.equal(lines[0]?.reference, "Rechnungsnummer: 3040")
    assert.equal(lines[1]?.reference, undefined)
    const csv = parseAuszug("Art,Produkt,Datum des Beginns,Datum des Abschlusses,Beschreibung,Betrag,Gebühr,Währung,Status,Kontostand\nTransfer,Giro,2026-12-16 9:14:01,2026-12-16 9:14:02,To Karl-Heinz Heidbuechel,-746.38,0,EUR,ABGESCHLOSSEN,2111.17\n")
    assert.equal(csv[0]?.signed, -746.38)
    assert.equal(csv[0]?.reference, undefined)
    const withColumn = parseAuszug("Datum;Betrag;Beschreibung;Referenz\n16.12.2026;-746,38;To Karl-Heinz Heidbuechel;3040\n")
    assert.equal(withColumn[0]?.reference, "3040")
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /line\.reference/)
    assert.match(inbox, /data-auszug-reference/)
  })

  it("confirms a receipt against the booking with the same amount and a close date", () => {
    const lines = parseAuszug(sparkasse)
    const matched = matchAuszug(lines, [
      { id: "fuel", date: "2025-03-14", dateRecognized: true, gross: 40, seller: "Aral" },
      { id: "baker", date: "2025-01-02", dateRecognized: true, gross: 488.48, seller: "Heidbüchel" },
    ])
    assert.equal(matched.lines.find((line) => line.counterparty === "Aral")?.status, "matched")
    assert.equal(matched.lines.find((line) => line.counterparty === "Heidbuechel")?.receiptId, "baker")
    assert.equal(matched.lines.find((line) => line.direction === "in")?.status, "open")
    assert.equal(matched.receipts.find((row) => row.receiptId === "fuel")?.status, "matched")
    assert.match(matched.receipts.find((row) => row.receiptId === "fuel")?.note ?? "", /40/)
  })

  it("does not confirm a receipt when only the amount matches or the line is already used", () => {
    const lines = parseAuszug("2025-03-01;-40,00;Aral;Diesel\n2025-03-02;-40,00;Shell;Diesel\n")
    const matched = matchAuszug(lines, [
      { id: "near", date: "2025-03-02", dateRecognized: true, gross: 40, seller: "Shell" },
      { id: "far", date: "2025-06-01", dateRecognized: true, gross: 40, seller: "Aral" },
      { id: "unread", date: "2025-03-02", dateRecognized: false, gross: 40, seller: "Ohne Datum" },
    ])
    assert.equal(matched.receipts.find((row) => row.receiptId === "near")?.status, "matched")
    assert.equal(matched.receipts.find((row) => row.receiptId === "far")?.status, "amount")
    assert.equal(matched.receipts.find((row) => row.receiptId === "unread")?.status, "open")
    assert.equal(matched.receipts.filter((row) => row.status === "matched").length, 1)
  })

  it("shows a statement date as day, month and year", () => {
    assert.equal(auszugDisplayDate("2026-08-01"), "01.08.2026")
    assert.equal(auszugDisplayDate("2025-12-31"), "31.12.2025")
    const fromIso = parseAuszug("2026-08-01;46,50;Boris Hamann;Abo")
    assert.equal(fromIso[0]?.date, "2026-08-01")
    assert.equal(auszugDisplayDate(fromIso[0]?.date ?? ""), "01.08.2026")
    const fromGerman = parseAuszug("01.08.2026;46,50;Boris Hamann;Abo")
    assert.equal(fromGerman[0]?.date, "2026-08-01")
    assert.equal(auszugDisplayDate(fromGerman[0]?.date ?? ""), "01.08.2026")
  })

  it("paints an incoming amount green and an outgoing amount red", () => {
    assert.match(auszugAmountTone(31.12), /text-green-600/)
    assert.match(auszugAmountTone(-45.4), /text-red-600/)
    assert.equal(auszugAmountTone(31.12).includes("text-red-600"), false)
    assert.equal(auszugAmountTone(-45.4).includes("text-green-600"), false)
    assert.match(auszugAmountTone(0), /text-green-600/)
  })

  it("keeps a long counterparty instead of cutting it off", () => {
    const longName = "Überweisung STRIPE SHOPIFY End-to-End-Ref. 2025-12-30T18:00:00 DE26390500000098005036 Zahlungsempfänger"
    const lines = parseAuszug(`31.12.2025 ${longName} 31,12 EUR`)
    assert.equal(lines[0]?.counterparty, longName)
    assert.equal(lines[0]?.counterparty.includes("..."), false)
    const csv = parseAuszug(`2025-12-31;31,12;${longName};Abo`)
    assert.equal(csv[0]?.counterparty, longName)
  })

  it("marks only a booking that already matches an uploaded receipt", () => {
    assert.equal(auszugDocumentMark("matched"), "✓")
    assert.equal(auszugDocumentMark("amount"), "")
    assert.equal(auszugDocumentMark("open"), "")
    const lines = parseAuszug(sparkasse)
    const matched = matchAuszug(lines, [
      { id: "fuel", date: "2025-03-14", dateRecognized: true, gross: 40, seller: "Aral" },
      { id: "late", date: "2025-06-01", dateRecognized: true, gross: 488.48, seller: "Später" },
    ])
    const fuel = matched.lines.find((line) => line.counterparty === "Aral")
    const baker = matched.lines.find((line) => line.counterparty === "Heidbuechel")
    const income = matched.lines.find((line) => line.direction === "in")
    assert.equal(auszugDocumentMark(fuel?.status ?? "open"), "✓")
    assert.equal(auszugDocumentMark(baker?.status ?? "open"), "")
    assert.equal(auszugDocumentMark(income?.status ?? "open"), "")
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /auszugDocumentMark\(line\.status\)/)
    assert.match(inbox, /data-auszug-document/)
    assert.match(inbox, />Чек</)
    assert.equal(inbox.includes(">Документ<"), false)
  })

  it("puts a check only when amount, date and seller all match", () => {
    assert.equal(auszugSellerMatches({ counterparty: "To Karl-Heinz Heidbuechel", purpose: "" }, "Heidbüchel"), true)
    assert.equal(auszugSellerMatches({ counterparty: "AliExpress", purpose: "" }, "Heidbüchel"), false)
    assert.equal(auszugSellerMatches({ counterparty: "To Kockartz AG", purpose: "" }, "Kockartz"), true)
    assert.equal(auszugSellerMatches({ counterparty: "AliExpress", purpose: "" }, ""), false)
    const lines = parseAuszug([
      "2026-12-01;-209,15;To Karl-Heinz Heidbuechel;Rechnung",
      "2026-12-01;-36,94;AliExpress;Bestellung",
      "2026-12-01;-36,94;DHL;Paket",
    ].join("\n"))
    const matched = matchAuszug(lines, [
      { id: "baker", date: "2026-12-01", dateRecognized: true, gross: 209.15, seller: "Heidbüchel" },
      { id: "same-sum", date: "2026-12-01", dateRecognized: true, gross: 36.94, seller: "Kockartz" },
    ])
    const baker = matched.lines.find((line) => line.counterparty.includes("Heidbuechel"))
    const shop = matched.lines.find((line) => line.counterparty === "AliExpress")
    const parcel = matched.lines.find((line) => line.counterparty === "DHL")
    assert.equal(baker?.status, "matched")
    assert.equal(auszugDocumentMark(baker?.status ?? "open"), "✓")
    assert.equal(shop?.status, "open")
    assert.equal(auszugDocumentMark(shop?.status ?? "open"), "")
    assert.equal(parcel?.status, "open")
    assert.equal(auszugDocumentMark(parcel?.status ?? "open"), "")
    assert.equal(matched.receipts.find((row) => row.receiptId === "same-sum")?.status, "open")
  })

  it("matches a Kockartz receipt when the invoice date was not recognized and only one booking fits", () => {
    const lines = parseAuszug("2026-12-01;-901,00;To Kockartz AG;Andere\n2026-12-01;-36,94;AliExpress;Bestellung\n")
    const matched = matchAuszug(lines, [
      { id: "kockartz", date: "2026-12-20", dateRecognized: false, gross: 901, seller: "Kockartz" },
    ])
    const baker = matched.lines.find((line) => line.counterparty === "To Kockartz AG")
    const shop = matched.lines.find((line) => line.counterparty === "AliExpress")
    assert.equal(baker?.status, "matched")
    assert.equal(auszugDocumentMark(baker?.status ?? "open"), "✓")
    assert.equal(shop?.status, "open")
    assert.equal(auszugDocumentMark(shop?.status ?? "open"), "")
  })

  it("does not guess a booking when the receipt date is unknown and two bookings fit", () => {
    const lines = parseAuszug("2026-12-01;-901,00;To Kockartz AG;Andere\n2026-12-08;-901,00;Kockartz AG;Andere\n")
    const matched = matchAuszug(lines, [
      { id: "kockartz", date: "2026-12-20", dateRecognized: false, gross: 901, seller: "Kockartz" },
    ])
    assert.equal(matched.lines.every((line) => line.status !== "matched"), true)
    assert.equal(matched.receipts[0]?.status, "open")
  })

  it("returns the Auszug line id only when amount, date and seller match", () => {
    const lines = parseAuszug([
      "2026-12-22;-295,12;IPS Karton.eu;Karte",
      "2026-12-03;-165,41;IPS Karton.eu;Karte",
      "2026-12-01;-36,94;AliExpress;Bestellung",
    ].join("\n"))
    const karton = lines.find((line) => line.amount === 295.12)
    assert.equal(
      matchedAuszugLineId(lines, [{ id: "box", date: "2026-12-21", dateRecognized: true, gross: 295.12, seller: "IPS Karton.eu" }]),
      karton?.id,
    )
    assert.equal(
      matchedAuszugLineId(lines, [{ id: "far", date: "2026-10-01", dateRecognized: true, gross: 295.12, seller: "IPS Karton.eu" }]),
      "",
    )
    assert.equal(
      matchedAuszugLineId(lines, [{ id: "other", date: "2026-12-21", dateRecognized: true, gross: 295.12, seller: "AliExpress" }]),
      "",
    )
    assert.equal(
      matchedAuszugLineId(lines, [{ id: "nodate", date: "2026-12-22", dateRecognized: false, gross: 165.41, seller: "IPS Karton.eu" }]),
      "",
    )
    assert.equal(matchedAuszugLineId(lines, []), "")
    assert.equal(auszugLineSelector(karton?.id ?? ""), `[data-auszug-line="${karton?.id}"]`)
    assert.equal(AUSZUG_FLASH_MS, 2500)
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const table = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(inbox, /matchedAuszugLine|auszugLineId/)
    assert.match(inbox, /scrollIntoView/)
    assert.match(inbox, /data-auszug-flash/)
    assert.match(inbox, /data-auszug-jump/)
    assert.match(inbox, /match\.status === "matched" && match\.lineId/)
    assert.match(inbox, /scrollToAuszugLine\(match\.lineId/)
    assert.match(inbox, /data-commerzbank-notice/)
    assert.match(inbox, /rememberAuszugJumpTarget/)
    assert.equal(inbox.includes("scrollToAuszugLine(id, column)"), false)
    assert.match(inbox, /AUSZUG_FLASH_MS/)
    assert.match(table, /data-auszug-line=\{line\.id\}/)
    assert.match(css, /data-auszug-flash/)
    assert.match(css, /auszug-line-flash/)
    assert.match(actions, /matchedAuszugLineId/)
    assert.match(actions, /matchedAuszugLineIdForReceipt/)
    assert.match(actions, /listReceipts/)
    assert.match(actions, /auszugLineId/)
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.match(page, /fileName: row\.fileName/)
    assert.match(page, /invoiceNumber: row\.invoiceNumber/)
    assert.match(page, /restoreMissingAuszugLines/)
    assert.match(store, /export async function restoreMissingAuszugLines/)
    assert.match(store, /missingAuszugLines/)
  })

  it("keeps two DHL invoices of the same day and amount on their own order-day payments", () => {
    assert.equal(auszugDhlOrderDate({ fileName: "DOF-261210XMCDZY9MTUQL-0062279212 Kopie.pdf" }), "2026-12-10")
    assert.equal(auszugDhlOrderDate({ invoiceNumber: "DOF-261222X67Q63HMPMUL-0062278482" }), "2026-12-22")
    const lines = parseAuszug([
      "2026-12-22;-60,90;DHL;DHL",
      "2026-12-10;-60,90;DHL;DHL",
    ].join("\n"))
    const receipts = [
      { id: "later-invoice", date: "2026-12-23", dateRecognized: true, gross: 60.9, seller: "DHL", fileName: "DOF-261210XMCDZY9MTUQL-0062279212 Kopie.pdf" },
      { id: "order-day", date: "2026-12-23", dateRecognized: true, gross: 60.9, seller: "DHL", invoiceNumber: "DOF-261222X67Q63HMPMUL-0062278482", fileName: "DOF-261222X67Q63HMPMUL-0062278482 (1).pdf" },
    ]
    const matched = matchAuszug(lines, receipts)
    const first = matched.receipts.find((row) => row.receiptId === "later-invoice")
    const second = matched.receipts.find((row) => row.receiptId === "order-day")
    assert.equal(first?.status, "matched")
    assert.equal(second?.status, "matched")
    assert.equal(first?.note, "Совпадает с проводкой 10.12.2026, -60,90 €")
    assert.equal(second?.note, "Совпадает с проводкой 22.12.2026, -60,90 €")
    assert.notEqual(first?.lineId, second?.lineId)
    assert.equal(matched.lines.filter((line) => line.status === "matched").length, 2)
    assert.equal(matchedAuszugLineId(lines, [receipts[1]!]), second?.lineId)
    assert.equal(matchedAuszugLineIdForReceipt(lines, receipts, "order-day"), second?.lineId)
    assert.equal(matchedAuszugLineIdForReceipt(lines, receipts, "later-invoice"), first?.lineId)
  })

  it("matches a DHL Paket invoice to the later debit of the gross amount", () => {
    const lines = parseAuszug("2026-12-04;-9,46;DHL;Lastschrift\n")
    const matched = matchAuszug(lines, [
      { id: "paket", date: "2026-11-30", dateRecognized: true, gross: 9.46, seller: "DHL" },
    ])
    assert.equal(matched.lines[0]?.status, "matched")
    assert.equal(matched.receipts[0]?.status, "matched")
  })

  it("restores a one-decimal Commerzbank payment that the saved book dropped", () => {
    const parsed = parseAuszug([
      "Buchungstag;Wertstellung;Umsatzart;Buchungstext;Betrag;Währung;IBAN Kontoinhaber;Kategorie;Sender;Empfänger;Verwendungszweck",
      "15.01.2026;15.01.2026;Überweisung;Überweisung;-712,8;EUR;;;Kockartz;Kockartz;Rechnung",
      "16.01.2026;16.01.2026;Lastschrift;Lastschrift;-460,53;EUR;;;Baecker;Baecker;Brot",
    ].join("\n"))
    const saved = parsed
      .filter((line) => line.signed !== -712.8)
      .map((line, index) => ({ ...line, id: `lieferung-2026-01-16-${index + 1}`, column: "lieferung" as const, bank: "commerzbank" as const }))
    const missing = missingAuszugLines(saved, parsed, "lieferung", "commerzbank")
    assert.equal(saved.some((line) => line.signed === -712.8), false)
    assert.equal(missing.length, 1)
    assert.equal(missing[0]?.date, "2026-01-15")
    assert.equal(missing[0]?.signed, -712.8)
    assert.equal(missing[0]?.id.startsWith("lieferung-2026-01-15"), true)
    assert.equal(saved[0]?.id, "lieferung-2026-01-16-1")
    const restored = [...saved, ...missing]
    const matched = matchAuszug(restored, [
      { id: "kockartz-jan", date: "2026-01-15", dateRecognized: true, gross: 712.8, seller: "Kockartz" },
    ])
    assert.equal(matched.receipts[0]?.status, "matched")
    assert.equal(matched.receipts[0]?.note, "Совпадает с проводкой 15.01.2026, -712,80 €")
    assert.equal(auszugDocumentMark(matched.lines.find((line) => line.signed === -712.8)?.status ?? "open"), "✓")
  })

  it("matches a split bakery invoice by the full sum, not by one half", () => {
    const lines = parseAuszug("2026-11-13;-223,59;Moss;Rechnung\n2026-11-26;-320,24;Moss;Rechnung\n2026-11-14;-153,89;Moss;Haelfte\n")
    const receipts = [
      { id: "moss-broet", date: "2026-11-10", dateRecognized: true, gross: 153.89, seller: "Moss", category: "broetli", invoiceNumber: "A" },
      { id: "moss-print", date: "2026-11-10", dateRecognized: true, gross: 69.7, seller: "Moss", category: "printen", invoiceNumber: "A" },
      { id: "moss-broet-2", date: "2026-11-20", dateRecognized: true, gross: 153.84, seller: "Moss", category: "broetli", invoiceNumber: "B" },
      { id: "moss-print-2", date: "2026-11-20", dateRecognized: true, gross: 166.4, seller: "Moss", category: "printen", invoiceNumber: "B" },
    ]
    const matched = matchAuszug(lines, receipts)
    assert.equal(matched.receipts.find((row) => row.receiptId === "moss-broet")?.status, "matched")
    assert.equal(matched.receipts.find((row) => row.receiptId === "moss-print")?.status, "matched")
    assert.equal(matched.receipts.find((row) => row.receiptId === "moss-broet")?.lineId, matched.lines.find((line) => line.amount === 223.59)?.id)
    assert.equal(matched.receipts.find((row) => row.receiptId === "moss-print")?.lineId, matched.receipts.find((row) => row.receiptId === "moss-broet")?.lineId)
    assert.equal(matched.receipts.find((row) => row.receiptId === "moss-broet-2")?.status, "matched")
    assert.equal(matched.receipts.find((row) => row.receiptId === "moss-print-2")?.lineId, matched.lines.find((line) => line.amount === 320.24)?.id)
    assert.equal(matched.lines.find((line) => line.amount === 153.89)?.status, "open")
    assert.match(matched.receipts.find((row) => row.receiptId === "moss-broet")?.note ?? "", /223,59/)
    const halfOnly = matchAuszug(parseAuszug("2026-11-13;-153,89;Moss;Haelfte\n"), receipts.slice(0, 2))
    assert.equal(halfOnly.receipts.every((row) => row.status === "open"), true)
    assert.equal(halfOnly.receipts[0]?.note, "В Auszug нет такой проводки")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(page, /category: row\.category/)
  })

  it("matches an o2 receipt to the Telefonica booking inside 15 days", () => {
    const lines = parseAuszug("2026-01-12;-39,60;Telefonica Germany;Rechnung\n2026-02-03;-39,60;Andere Firma;Rechnung\n")
    const matched = matchAuszug(lines, [
      { id: "o2-jan", date: "2026-01-02", dateRecognized: true, gross: 39.6, seller: "o2" },
    ])
    assert.equal(auszugSellerMatches({ counterparty: "Telefonica Germany", purpose: "Rechnung" }, "o2"), true)
    assert.equal(auszugSellerMatches({ counterparty: "Telefonica Germany", purpose: "Rechnung" }, "O2"), true)
    assert.equal(auszugSellerMatches({ counterparty: "Andere Firma", purpose: "Rechnung" }, "o2"), false)
    assert.equal(matched.receipts[0]?.status, "matched")
    assert.equal(matched.receipts[0]?.lineId, matched.lines.find((line) => line.date === "2026-01-12")?.id)
    assert.match(matched.receipts[0]?.note ?? "", /39,60/)
    const upper = matchAuszug(lines, [
      { id: "o2-upper", date: "2026-01-02", dateRecognized: true, gross: 39.6, seller: "O2" },
    ])
    assert.equal(upper.receipts[0]?.status, "matched")
    const late = matchAuszug(parseAuszug("2026-02-03;-39,60;Telefonica Germany;Rechnung\n"), [
      { id: "o2-late", date: "2026-01-02", dateRecognized: true, gross: 39.6, seller: "o2" },
    ])
    assert.equal(late.receipts[0]?.status, "amount")
    const other = matchAuszug(parseAuszug("2026-01-12;-39,60;Andere Firma;Rechnung\n"), [
      { id: "o2-other", date: "2026-01-02", dateRecognized: true, gross: 39.6, seller: "o2" },
    ])
    assert.equal(other.receipts[0]?.status, "open")
    assert.equal(other.receipts[0]?.note, "В Auszug нет такой проводки")
  })

  it("matches a bakery payment that left the account eight days after the invoice date", () => {
    const lines = parseAuszug("2026-12-01;-209,15;To Karl-Heinz Heidbuechel;Rechnung\n")
    const matched = matchAuszug(lines, [
      { id: "heid", date: "2026-11-23", dateRecognized: true, gross: 209.15, seller: "Heidbüchel" },
    ])
    assert.equal(matched.lines[0]?.status, "matched")
    assert.equal(auszugDocumentMark(matched.lines[0]?.status ?? "open"), "✓")
  })

  it("finds an Auszug line by the amount typed above the sum column", () => {
    assert.equal(auszugAmountQuery("712,80"), 712.8)
    assert.equal(auszugAmountQuery("712.80"), 712.8)
    assert.equal(auszugAmountQuery("712,8"), 712.8)
    assert.equal(auszugAmountQuery("-712,80"), 712.8)
    assert.equal(auszugAmountQuery(" 712,80 € "), 712.8)
    assert.equal(auszugAmountQuery(""), null)
    assert.equal(auszugAmountQuery("Kockartz"), null)
    const payment = { amount: 712.8, signed: -712.8, purpose: "Rechnung" }
    const other = { amount: 460.53, signed: -460.53, purpose: "Brot" }
    assert.equal(auszugLineMatchesAmount(payment, "712,80"), true)
    assert.equal(auszugLineMatchesAmount(payment, "712,8"), true)
    assert.equal(auszugLineMatchesAmount(other, "712,80"), false)
    assert.equal(auszugLineMatchesAmount(payment, ""), true)
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const table = inbox.slice(inbox.indexOf("function AuszugTable"), inbox.indexOf("function AuszugRow"))
    assert.match(inbox, /Поиск по сумме/)
    assert.match(inbox, /data-auszug-amount-search/)
    assert.match(inbox, /auszugLineMatchesAmount/)
    assert.equal(table.indexOf("Поиск по сумме") > 0 && table.indexOf("Поиск по сумме") < table.indexOf(">Сумма<"), true)
  })

  it("shows date, purpose and the colored amount, without a Who column or a movement column", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, />Дата</)
    assert.equal(inbox.includes(">Кто<"), false)
    assert.match(inbox, />Назначение</)
    assert.match(inbox, /data-auszug-purpose/)
    assert.match(inbox, />Сумма</)
    assert.match(inbox, /auszugAmountTone\(line\.signed\)/)
    assert.match(inbox, /auszugDisplayDate\(line\.date\)/)
    assert.match(inbox, /break-words/)
    assert.equal(inbox.includes("truncate"), false)
    assert.equal(inbox.includes("{line.date}"), false)
    assert.equal(inbox.includes(">Движение<"), false)
    assert.equal(inbox.includes(">Документ<"), false)
    assert.equal(inbox.includes("Поступление"), false)
    assert.equal(inbox.includes("Списание"), false)
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(page, /<AuszugInbox/)
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    assert.equal(board.includes("auszugAmountTone"), false)
  })

  it("marks a booking as Privat and keeps that mark when the same year is uploaded again", () => {
    assert.equal(AUSZUG_PRIVATE_LABEL, "Privat")
    const lines = parseAuszug(sparkasse)
    assert.equal(lines.every((line) => line.private !== true), true)
    const marked = applyAuszugPrivate(lines, lines[0]?.id ?? "", true)
    assert.equal(marked[0]?.private, true)
    assert.equal(marked[1]?.private === true, false)
    const cleared = applyAuszugPrivate(marked, lines[0]?.id ?? "", false)
    assert.equal(cleared[0]?.private, false)
    assert.deepEqual(applyAuszugPrivate(marked, "missing", true), marked)
    const again = parseAuszug(sparkasse).map((line, index) => ({ ...line, id: `again-${index}` }))
    const kept = preserveAuszugPrivate(marked, again)
    assert.equal(kept[0]?.private, true)
    assert.equal(kept[1]?.private, false)
    const other = parseAuszug("2025-04-01;-12,00;Shop;Kaffee")
    assert.equal(preserveAuszugPrivate(marked, other)[0]?.private, false)
  })

  it("does not mark owner deposits as investment until the user chooses that category", () => {
    assert.equal(AUSZUG_INVESTMENT_LABEL, "Investition")
    const google = parseAuszug("2026-07-28;49,33;Google Pay Einzahlung von *6504;Google Pay")
    const own = parseAuszug("2026-09-26;100,00;Zahlung von EVGENII ESAULKO;Zahlung")
    const sale = parseAuszug("2026-12-14;2985,69;Amazon Payments;Auszahlung")
    assert.equal(auszugIsInvestment(google[0]!), false)
    assert.equal(auszugIsInvestment(own[0]!), false)
    assert.equal(auszugIsInvestment(sale[0]!), false)
    const marked = applyAuszugInvestment(own, own[0]!.id, true)
    assert.equal(auszugIsInvestment(marked[0]!), true)
    const cleared = applyAuszugInvestment(marked, own[0]!.id, false)
    assert.equal(cleared[0]?.investment, false)
    assert.equal(auszugIsInvestment(cleared[0]!), false)
    const again = parseAuszug("2026-09-26;100,00;Zahlung von EVGENII ESAULKO;Zahlung").map((line) => ({ ...line, id: "again" }))
    assert.equal(preserveAuszugInvestment(cleared, again)[0]?.investment, false)
    assert.equal(preserveAuszugInvestment(marked, again)[0]?.investment, true)
    assert.equal(auszugShowsInvestmentControl(sale[0]!), true)
  })

  it("keeps a manual investment mark on Amazon, eBay and DHL credits", () => {
    const amazon = parseAuszug("2026-12-14;2985,69;Zahlung von AMAZON PAYMENTS EUROPE S.C.A.;Auszahlung")
    const ebay = parseAuszug("2026-12-21;9,52;Zahlung von EBAY S.A.R.L.;Auszahlung")
    const dhl = parseAuszug("2026-11-30;30,11;DHL;Gutschrift")
    assert.equal(auszugIsInvestment({ ...amazon[0]!, investment: true }), true)
    assert.equal(auszugIsInvestment({ ...ebay[0]!, investment: true }), true)
    assert.equal(auszugIsInvestment({ ...dhl[0]!, investment: true }), true)
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(inbox, /AuszugCategorySelect/)
    assert.equal(inbox.includes("InvestmentToggle"), false)
    assert.match(page, /Инвестиция/)
  })

  it("shows the category control and keeps dates as day, month and year", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const lib = readFileSync(new URL("./finance-auszug.ts", import.meta.url), "utf8")
    assert.match(inbox, /AuszugCategorySelect/)
    assert.match(inbox, /italic/)
    assert.match(inbox, /auszugDisplayDate\(line\.date\)/)
    assert.match(lib, /AUSZUG_PRIVATE_LABEL = "Privat"/)
    assert.equal(inbox.includes(">private<"), false)
    assert.equal(inbox.includes(">Private<"), false)
    assert.equal(inbox.includes("InvestmentToggle"), false)
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.match(actions, /setFinanceAuszugPrivate/)
    assert.match(actions, /financeOpen/)
    assert.match(store, /preserveAuszugPrivate/)
    assert.match(store, /keepAuszugOutsideUpload/)
    assert.match(store, /files/)
    assert.match(actions, /getAll\("auszug"\)/)
    assert.match(inbox, /multiple/)
    const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8")
    assert.match(config, /@napi-rs\/canvas/)
  })

  it("keeps the Finanzbericht books and adds the Auszug next to the receipts", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const report = readFileSync(new URL("./finance-report.ts", import.meta.url), "utf8")
    assert.match(page, /financeReport\(/)
    assert.match(page, /<ReceiptInbox/)
    assert.match(page, /<AuszugInbox/)
    assert.match(inbox, /Чеки/)
    assert.match(inbox, /Auszug/)
    assert.equal(report.includes("parseAuszug"), false)
  })

  it("puts Чеки right after the Auszug upload, before the long booking table", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const headerAt = page.indexOf("data-finance-header")
    const columnsAt = page.indexOf("<FinanceColumns")
    const uploadAt = page.indexOf('part="upload"')
    const receiptsAt = page.indexOf("<ReceiptInbox")
    const tableAt = page.indexOf('part="table"')
    const summaryAt = page.indexOf("data-finance-summary")
    const papersAt = page.indexOf("<Papers")
    assert.equal(headerAt > 0, true)
    assert.equal(columnsAt > headerAt, true)
    assert.equal(uploadAt > columnsAt, true)
    assert.equal(receiptsAt > uploadAt, true)
    assert.equal(tableAt > receiptsAt, true)
    assert.equal(summaryAt > tableAt, true)
    assert.equal(papersAt > summaryAt, true)
    assert.match(inbox, /part === "upload"/)
    assert.match(inbox, /part === "table"/)
    assert.match(inbox, /Загрузить Auszug/)
    assert.match(inbox, /summary-zebra/)
    assert.match(inbox, /data-auszug-month/)
    assert.match(inbox, /auszugMonthGroups/)
    assert.match(receipts, /Чеки/)
    assert.equal(page.includes("<AuszugInbox year={selected} lines={auszug.lines} />"), false)
  })

  it("keeps one Revolut payment when CSV has a start date and PDF has the completion date", () => {
    const csv = parseAuszug([
      "Art,Produkt,Datum des Beginns,Datum des Abschlusses,Beschreibung,Betrag,Gebühr,Währung,Status,Kontostand",
      "Kartenbezahlung,Giro,2026-12-21 20:29:54,2026-12-22 10:53:55,IPS Karton.eu,-295.12,0,EUR,ABGESCHLOSSEN,386.76",
      "Kartenbezahlung,Giro,2026-12-19 9:41:25,2026-12-20 10:48:18,AliExpress,-38.94,0,EUR,ABGESCHLOSSEN,827.28",
    ].join("\n")).map((line, index) => ({ ...line, id: `csv-${index + 1}`, column: "printen" as const, bank: "revolut" as const }))
    const pdf = parseAuszug([
      "Datum Beschreibung Geldausgang Geldeingang Kontostand",
      "22.12.2026 IPS Karton.eu 295,12€ 386,76€",
      "20.12.2026 AliExpress 38,94€ 827,28€",
    ].join("\n")).map((line, index) => ({ ...line, id: `pdf-${index + 1}`, column: "printen" as const, bank: "revolut" as const }))
    assert.deepEqual(
      csv.map((line) => [line.date, line.counterparty, line.signed]),
      [
        ["2026-12-22", "IPS Karton.eu", -295.12],
        ["2026-12-20", "AliExpress", -38.94],
      ],
    )
    const collapsed = collapseAuszugPaymentDupes([...csv, ...pdf])
    assert.equal(collapsed.filter((line) => line.counterparty === "IPS Karton.eu").length, 1)
    assert.equal(collapsed.filter((line) => line.counterparty === "AliExpress").length, 1)
    assert.equal(collapsed.find((line) => line.counterparty === "IPS Karton.eu")?.date, "2026-12-22")
    assert.equal(collapsed.find((line) => line.counterparty === "AliExpress")?.date, "2026-12-20")
  })

  it("collapses the saved start-date copy of a Revolut payment and keeps two real same-amount charges", () => {
    const lines = collapseAuszugPaymentDupes([
      { id: "printen-2026-12-21-43", date: "2026-12-21", amount: 295.12, signed: -295.12, direction: "out" as const, counterparty: "IPS Karton.eu", purpose: "IPS Karton.eu", column: "printen" as const, bank: "revolut" as const, betriebsausgabeExpense: true },
      { id: "printen-2026-12-22-r41", date: "2026-12-22", amount: 295.12, signed: -295.12, direction: "out" as const, counterparty: "IPS Karton.eu", purpose: "", column: "printen" as const, bank: "revolut" as const, betriebsausgabeExpense: true },
      { id: "printen-2026-12-19-37", date: "2026-12-19", amount: 38.94, signed: -38.94, direction: "out" as const, counterparty: "AliExpress", purpose: "AliExpress", column: "printen" as const, bank: "revolut" as const },
      { id: "printen-2026-12-20-r35", date: "2026-12-20", amount: 38.94, signed: -38.94, direction: "out" as const, counterparty: "AliExpress", purpose: "", column: "printen" as const, bank: "revolut" as const },
      { id: "printen-2026-12-20-r155", date: "2026-12-20", amount: 38.94, signed: -38.94, direction: "out" as const, counterparty: "AliExpress", purpose: "Händler", column: "printen" as const, bank: "revolut" as const },
      { id: "printen-2026-11-26-113", date: "2026-11-26", amount: 75.39, signed: -75.39, direction: "out" as const, counterparty: "DHL", purpose: "Händler", column: "printen" as const, bank: "revolut" as const },
      { id: "printen-2026-11-27-114", date: "2026-11-27", amount: 75.39, signed: -75.39, direction: "out" as const, counterparty: "DHL", purpose: "Händler", column: "printen" as const, bank: "revolut" as const },
    ])
    assert.deepEqual(
      lines.map((line) => [line.date, line.counterparty, line.signed]),
      [
        ["2026-12-22", "IPS Karton.eu", -295.12],
        ["2026-12-20", "AliExpress", -38.94],
        ["2026-11-26", "DHL", -75.39],
        ["2026-11-27", "DHL", -75.39],
      ],
    )
    assert.equal(lines.find((line) => line.counterparty === "IPS Karton.eu")?.betriebsausgabeExpense, true)
  })

  it("keeps two same-day Revolut charges when every statement lists both", () => {
    const payment = (date: string, purpose: string, id: string) => ({
      id,
      date,
      amount: 60.9,
      signed: -60.9,
      direction: "out" as const,
      counterparty: "DHL",
      purpose,
      column: "printen" as const,
      bank: "revolut" as const,
    })
    const source = [
      payment("2026-12-15", "DHL", "a"),
      payment("2026-12-15", "DHL", "b"),
    ]
    const projected = projectAuszugLines(
      [
        payment("2026-12-14", "DHL", "start-1"),
        payment("2026-12-14", "DHL", "start-2"),
        payment("2026-12-15", "", "pdf-1"),
        payment("2026-12-15", "Händler", "sheet-1"),
      ],
      [
        { column: "printen", bank: "revolut", lines: source },
        { column: "printen", bank: "revolut", lines: [payment("2026-12-15", "", "pdf-a"), payment("2026-12-15", "", "pdf-b")] },
      ],
    )
    assert.equal(projected.filter((line) => line.date === "2026-12-15").length, 2)
    assert.equal(projected.some((line) => line.date === "2026-12-14"), false)
  })

  it("keeps two same-day Revolut charges of the same amount when the PDF lists both", () => {
    const pdf = parseAuszug([
      "15.12.2026 DHL 60,90€ 2.985,54€",
      "15.12.2026 DHL 60,90€ 2.924,64€",
    ].join("\n"))
    assert.equal(pdf.length, 2)
    const collapsed = collapseAuszugPaymentDupes([
      { id: "start-1", date: "2026-12-14", amount: 60.9, signed: -60.9, direction: "out" as const, counterparty: "DHL", purpose: "DHL", column: "printen" as const, bank: "revolut" as const },
      { id: "start-2", date: "2026-12-14", amount: 60.9, signed: -60.9, direction: "out" as const, counterparty: "DHL", purpose: "DHL", column: "printen" as const, bank: "revolut" as const },
      { id: "pdf-1", date: "2026-12-15", amount: 60.9, signed: -60.9, direction: "out" as const, counterparty: "DHL", purpose: "", column: "printen" as const, bank: "revolut" as const },
      { id: "pdf-2", date: "2026-12-15", amount: 60.9, signed: -60.9, direction: "out" as const, counterparty: "DHL", purpose: "", column: "printen" as const, bank: "revolut" as const },
    ])
    assert.equal(collapsed.length, 2)
    assert.deepEqual(collapsed.map((line) => line.date), ["2026-12-15", "2026-12-15"])
  })

  it("keeps two identical Commerzbank charges that the bank statement lists twice", () => {
    const lines = collapseAuszugPaymentDupes([
      { id: "lieferung-1", date: "2026-11-11", amount: 3.99, signed: -3.99, direction: "out" as const, counterparty: "Revolut", purpose: "Revolut", column: "lieferung" as const, bank: "commerzbank" as const },
      { id: "lieferung-2", date: "2026-11-11", amount: 3.99, signed: -3.99, direction: "out" as const, counterparty: "Revolut", purpose: "Revolut", column: "lieferung" as const, bank: "commerzbank" as const },
    ])
    assert.equal(lines.length, 2)
  })

  it("keeps the completion date and the category when the start-date copy is removed", () => {
    const source = parseAuszug([
      "Art,Produkt,Datum des Beginns,Datum des Abschlusses,Beschreibung,Betrag,Gebühr,Währung,Status,Kontostand",
      "Kartenbezahlung,Giro,2026-12-21 20:29:54,2026-12-22 10:53:55,IPS Karton.eu,-295.12,0,EUR,ABGESCHLOSSEN,386.76",
    ].join("\n")).map((line, index) => ({ ...line, id: `src-${index + 1}`, column: "printen" as const, bank: "revolut" as const }))
    const projected = projectAuszugLines(
      [
        { id: "printen-2026-12-21-43", date: "2026-12-21", amount: 295.12, signed: -295.12, direction: "out" as const, counterparty: "IPS Karton.eu", purpose: "IPS Karton.eu", column: "printen" as const, bank: "revolut" as const, betriebsausgabeExpense: true },
        { id: "printen-2026-12-22-r41", date: "2026-12-22", amount: 295.12, signed: -295.12, direction: "out" as const, counterparty: "IPS Karton.eu", purpose: "", column: "printen" as const, bank: "revolut" as const },
        { id: "printen-2026-11-30-15", date: "2026-11-30", amount: 30.11, signed: 30.11, direction: "in" as const, counterparty: "Referenz: DHL", purpose: "", column: "printen" as const, bank: "revolut" as const },
        { id: "printen-2026-11-30-amazon-fee", date: "2026-11-30", amount: 1045.06, signed: -1045.06, direction: "out" as const, counterparty: "Amazon", purpose: "Amazon", column: "printen" as const },
      ],
      [{ column: "printen", bank: "revolut", lines: source }],
    )
    assert.equal(projected.filter((line) => line.counterparty === "IPS Karton.eu").length, 1)
    assert.equal(projected.find((line) => line.counterparty === "IPS Karton.eu")?.date, "2026-12-22")
    assert.equal(projected.find((line) => line.counterparty === "IPS Karton.eu")?.betriebsausgabeExpense, true)
    assert.equal(projected.some((line) => /^referenz:/i.test(line.counterparty)), false)
    assert.equal(projected.some((line) => line.id === "printen-2026-11-30-amazon-fee"), true)
  })

  it("does not restore a PDF copy of a Revolut payment that is already in the book", () => {
    const saved = parseAuszug([
      "Art,Produkt,Datum des Beginns,Datum des Abschlusses,Beschreibung,Betrag,Gebühr,Währung,Status,Kontostand",
      "Kartenbezahlung,Giro,2026-12-21 20:29:54,2026-12-22 10:53:55,IPS Karton.eu,-295.12,0,EUR,ABGESCHLOSSEN,386.76",
    ].join("\n")).map((line, index) => ({ ...line, id: `printen-2026-12-22-${index + 1}`, column: "printen" as const, bank: "revolut" as const }))
    const pdf = parseAuszug("22.12.2026 IPS Karton.eu 295,12€ 386,76€")
    const missing = missingAuszugLines(saved, pdf, "printen", "revolut")
    assert.equal(missing.length, 0)
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    assert.match(store, /projectAuszugLines/)
  })

  it("shows the merchant name when Revolut purpose is only Händler", () => {
    assert.equal(auszugShownPurpose({ counterparty: "DHL", purpose: "Händler" }), "DHL")
    assert.equal(auszugShownPurpose({ counterparty: "Amazon", purpose: "Händler" }), "Amazon")
    assert.equal(auszugShownPurpose({ counterparty: "DHL", purpose: "Paket" }), "Paket")
    assert.equal(auszugShownPurpose({ counterparty: "", purpose: "Geld einzahlen" }), "Geld einzahlen")
  })
})
