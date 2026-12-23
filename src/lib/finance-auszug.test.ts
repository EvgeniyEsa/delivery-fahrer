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
  auszugDocumentMark,
  auszugIsInvestment,
  auszugLineSelector,
  auszugSellerMatches,
  matchAuszug,
  matchedAuszugLineId,
  parseAuszug,
  preserveAuszugInvestment,
  preserveAuszugPrivate,
} from "./finance-auszug.ts"

const sparkasse = [
  '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer";"BLZ";"Betrag";"Waehrung";"Info"',
  '"DE12";"02.01.2025";"02.01.2025";"Lastschrift";"Rechnung 3023";"Heidbuechel";;;"-488,48";"EUR";"Umsatz gebucht"',
  '"DE12";"03.01.2025";"03.01.2025";"Gutschrift";"Abo Januar";"Boris Hamann";;;"46,50";"EUR";"Umsatz gebucht"',
  '"DE12";"12.03.2025";"12.03.2025";"Kartenzahlung";"Diesel";"Aral";;;"-40,00";"EUR";"Umsatz gebucht"',
].join("\n")

describe("Finanzbericht Auszug", () => {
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

  it("reads a plain CSV and a text row from a PDF", () => {
    const plain = parseAuszug("2025-03-12;-40.00;Aral;Diesel\n12.03.2025 Aral Tankstelle -40,00 EUR\n")
    assert.equal(plain[0]?.date, "2025-03-12")
    assert.equal(plain[0]?.signed, -40)
    assert.equal(plain[0]?.counterparty, "Aral")
    assert.equal(plain[1]?.date, "2025-03-12")
    assert.equal(plain[1]?.amount, 40)
    assert.equal(plain[1]?.direction, "out")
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
        ["2026-11-30", "DHL", -28.98],
        ["2026-11-30", "DHL", -75.39],
        ["2026-11-30", "AliExpress", -36.94],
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
    assert.match(inbox, /AUSZUG_FLASH_MS/)
    assert.match(table, /data-auszug-line=\{line\.id\}/)
    assert.match(css, /data-auszug-flash/)
    assert.match(css, /auszug-line-flash/)
    assert.match(actions, /matchedAuszugLineId/)
    assert.match(actions, /auszugLineId/)
  })

  it("matches a bakery payment that left the account eight days after the invoice date", () => {
    const lines = parseAuszug("2026-12-01;-209,15;To Karl-Heinz Heidbuechel;Rechnung\n")
    const matched = matchAuszug(lines, [
      { id: "heid", date: "2026-11-23", dateRecognized: true, gross: 209.15, seller: "Heidbüchel" },
    ])
    assert.equal(matched.lines[0]?.status, "matched")
    assert.equal(auszugDocumentMark(matched.lines[0]?.status ?? "open"), "✓")
  })

  it("shows date, counterparty and the colored amount, without movement or purpose columns", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, />Дата</)
    assert.match(inbox, />Кто</)
    assert.match(inbox, />Сумма</)
    assert.match(inbox, /auszugAmountTone\(line\.signed\)/)
    assert.match(inbox, /auszugDisplayDate\(line\.date\)/)
    assert.match(inbox, /break-words/)
    assert.equal(inbox.includes("truncate"), false)
    assert.equal(inbox.includes("{line.date}"), false)
    assert.equal(inbox.includes(">Движение<"), false)
    assert.equal(inbox.includes(">Назначение<"), false)
    assert.equal(inbox.includes(">Документ<"), false)
    assert.equal(inbox.includes("Поступление"), false)
    assert.equal(inbox.includes("Списание"), false)
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(page, /<AuszugInbox/)
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    assert.equal(board.includes("auszugAmountTone"), false)
  })

  it("marks a booking as приват and keeps that mark when the same year is uploaded again", () => {
    assert.equal(AUSZUG_PRIVATE_LABEL, "приват")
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

  it("reads owner deposits for DHL as investment, not as income", () => {
    assert.equal(AUSZUG_INVESTMENT_LABEL, "инвестиция")
    const google = parseAuszug("2026-07-28;49,33;Google Pay Einzahlung von *6504;Google Pay")
    const own = parseAuszug("2026-09-26;100,00;Zahlung von EVGENII ESAULKO;Zahlung")
    const sale = parseAuszug("2026-12-14;2985,69;Amazon Payments;Auszahlung")
    assert.equal(auszugIsInvestment(google[0]!), true)
    assert.equal(auszugIsInvestment(own[0]!), true)
    assert.equal(auszugIsInvestment(sale[0]!), false)
    const cleared = applyAuszugInvestment([{ ...own[0]!, investment: true }], own[0]!.id, false)
    assert.equal(cleared[0]?.investment, false)
    assert.equal(auszugIsInvestment(cleared[0]!), false)
    const again = parseAuszug("2026-09-26;100,00;Zahlung von EVGENII ESAULKO;Zahlung").map((line) => ({ ...line, id: "again" }))
    assert.equal(preserveAuszugInvestment(cleared, again)[0]?.investment, false)
    const marked = applyAuszugInvestment([{ ...sale[0]!, investment: false }], sale[0]!.id, true)
    assert.equal(auszugIsInvestment(marked[0]!), true)
  })

  it("shows the инвестиция control on incoming Auszug rows", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(inbox, /AUSZUG_INVESTMENT_LABEL/)
    assert.match(inbox, /line\.signed > 0/)
    assert.match(page, /Инвестиция/)
  })

  it("shows the приват control and keeps dates as day, month and year", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const lib = readFileSync(new URL("./finance-auszug.ts", import.meta.url), "utf8")
    assert.match(inbox, /AUSZUG_PRIVATE_LABEL/)
    assert.match(inbox, /italic/)
    assert.match(inbox, /auszugDisplayDate\(line\.date\)/)
    assert.match(lib, /AUSZUG_PRIVATE_LABEL = "приват"/)
    assert.equal(inbox.includes(">private<"), false)
    assert.equal(inbox.includes(">Private<"), false)
    assert.equal(inbox.includes("{AUSZUG_PRIVATE_LABEL}"), true)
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
})
