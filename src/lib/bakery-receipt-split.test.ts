import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { bakeryReceiptParts, collapseSplitReceipts, receiptFileId, splitBakeryReceipt, storedReceiptAlreadySplit } from "./bakery-receipt-split.ts"

const MOSS_MIXED = [
  "Bäckerei Moss GmbH",
  "Rechnung",
  "Rechnungs-Nr:",
  "00023222",
  "20.11.2026",
  "1 Brötchen 74 74 0,52 21,16",
  "15 Streuselbrötchen 12 12 1,50 9,90",
  "16 Rosinenbrötchen 12 12 1,40 9,24",
  "20 Dinkel-Chia-Brötchen 25 25 1,10 15,13",
  "26 Schoko-Streuselbrötchen 5 5 1,75 4,81",
  "29 Croissant 20 20 1,50 19,50",
  "30 Schokocreme-Croissant 2 2 2,50 3,25",
  "31 Laugenbrötchen 16 16 1,10 9,68",
  "39 Dinkel Kaiser 10 10 1,10 6,05",
  "51 Vollkornbrötchen 26 26 1,20 17,16",
  "53 Mürbchen 32 32 1,10 19,36",
  "72 Röggelchen 15 15 1,10 9,08",
  "80 Doppel Oben 13 13 1,10 7,87",
  "115 MOSS Baguette 1 1 3,00 1,65",
  "3601 Kräuter Printe 25 25 4,10 102,50 7 %",
  "3994 Kräuter-Mandel Möppchen 9 9 7,10 63,90",
  "Printen/Kekse 166,40 0,0",
  "Rechnungsbetrag: 320,24 €",
]

describe("bakery receipt split", () => {
  it("splits a mixed Moss invoice into Brötchen and Printen amounts", () => {
    const split = splitBakeryReceipt(MOSS_MIXED.join("\n"), 320.24)
    assert.ok(split)
    assert.equal(split.broetli, 153.84)
    assert.equal(split.printen, 166.4)
    assert.equal(split.verpackung, 0)
    assert.equal(Math.round((split.broetli + split.printen) * 100) / 100, 320.24)
  })

  it("keeps a bun-only bakery invoice entirely in Brötli", () => {
    const split = splitBakeryReceipt(
      ["Heidbüchel", "105 Brötchen 0001 0,50 35 % 34,12", "Rechnungsbetrag € 513,08"].join("\n"),
      513.08,
    )
    assert.ok(split)
    assert.equal(split.broetli, 513.08)
    assert.equal(split.printen, 0)
  })

  it("keeps a Printen-only bakery invoice entirely in Printen", () => {
    const split = splitBakeryReceipt(
      ["Kockartz", "Printen Choco 200 g 8 3,59 28,72", "Rechnungsbetrag: 28,72 €"].join("\n"),
      28.72,
    )
    assert.ok(split)
    assert.equal(split.printen, 28.72)
    assert.equal(split.broetli, 0)
  })

  it("keeps a Kockartz Printen invoice with Spekulatius entirely in Printen", () => {
    const split = splitBakeryReceipt(
      [
        "RECHNUNG Kunde Nr: 40000237",
        "Nr: 202/6172/93777 Datum: 30/11/26",
        "72 KRÄUTERPRINTEN 200 GR BEUTEL 716 2,45 176,40",
        "57 PRINTEN CHOCO 200 GR BEUTEL 718 3,59 204,63",
        "7 PRINTEN CHOCO NUSS 200 G BEUTEL 720 4,29 30,03",
        "2 SAFTPRINTEN CHOCO MILCH 200 GR BEUTEL 724 3,89 7,78",
        "12 SAFTPRINTEN CHOCO NUSS 200GR BEUTEL 726 4,60 55,20",
        "4 SAFTPRINTEN MANDELMILCH 200 GR BEUTEL 728 4,60 18,40",
        "16 PRINTEN KONFEKT 200 GR BEUTEL 731 4,97 79,52",
        "1 PRINTENKONF.300G BEUTEL 734 7,88 7,88",
        "12 SAFTPRINTEN WEISS 200 GR BEUTEL 733 3,95 47,40",
        "30 SPEKULATIUS 200 GR BEUTEL 756 3,13 93,90",
        "48 SPEKULATIUS MANDEL 200 GR BEUTEL 758 3,59 172,32",
        "2 SPEKULATIUS CHOCO 200 GR BEUTEL 760 3,77 7,54",
        "Warenwert MWSt % MWSt Betrag Zu zahlen",
        "901,00 0,00 901,00",
      ].join("\n"),
      901,
    )
    assert.ok(split)
    assert.equal(split.printen, 901)
    assert.equal(split.broetli, 0)
    assert.equal(split.verpackung, 0)
  })

  it("puts boxes into Verpackung and does not use the bakery name alone", () => {
    const boxes = splitBakeryReceipt("Verpackung\nFolding Box\nSumme: 226,60", 226.6)
    assert.ok(boxes)
    assert.equal(boxes.verpackung, 226.6)
    assert.equal(boxes.printen, 0)
    assert.equal(boxes.broetli, 0)
    assert.equal(splitBakeryReceipt("Bäckerei Moss GmbH\nRechnung\nRechnungsbetrag: 179,47 €", 179.47), null)
  })

  it("does not split a stored half of a mixed invoice a second time", () => {
    const split = splitBakeryReceipt(MOSS_MIXED.join("\n"), 320.24)
    assert.ok(split)
    const parts = bakeryReceiptParts(split)
    assert.equal(storedReceiptAlreadySplit({ category: "broetli", gross: 153.84 }, parts), true)
    assert.equal(storedReceiptAlreadySplit({ category: "printen", gross: 166.4 }, parts), true)
    assert.equal(storedReceiptAlreadySplit({ category: "printen", gross: 320.24 }, parts), false)
  })

  it("counts Moss Moppen and Printenkiste as Printen on the 223.59 invoice", () => {
    const split = splitBakeryReceipt(
      [
        "Bäckerei Moss GmbH",
        "1 Brötchen 63 63 0,52 18,02",
        "15 Streuselbrötchen 15 15 1,50 12,38",
        "16 Rosinenbrötchen 12 12 1,40 9,24",
        "20 Dinkel-Chia-Brötchen 19 19 1,10 11,50",
        "26 Schoko-Streuselbrötchen 5 5 1,75 4,81",
        "29 Croissant 16 16 1,50 15,60",
        "30 Schokocreme-Croissant 4 4 2,50 6,50",
        "31 Laugenbrötchen 27 27 1,10 16,34",
        "39 Dinkel Kaiser 10 10 1,10 6,05",
        "51 Vollkornbrötchen 16 16 1,20 10,56",
        "53 Mürbchen 32 32 1,10 19,36",
        "72 Röggelchen 16 16 1,10 9,68",
        "80 Doppel Oben 10 10 1,10 6,05",
        "476 Printenkiste 1 ungefüllt 1 1 6,00 6,00",
        "477 Printenkiste 2 ungefüllt 1 1 9,30 9,30",
        "1395 Belgischer Reisfladen 1 1 7,80 7,80",
        "3601 Kräuter Printe 12 12 4,10 49,20 7 %",
        "3644 Kräuter-Mandel-Moppen 1 1 5,20 5,20 7 %",
        "Rechnungsbetrag: 223,59 €",
      ].join("\n"),
      223.59,
    )
    assert.ok(split)
    assert.equal(split.printen, 69.7)
    assert.equal(split.broetli, 153.89)
    assert.equal(Math.round((split.broetli + split.printen) * 100) / 100, 223.59)
  })

  it("splits a mixed Heidbüchel invoice whose line total stands after the discount", () => {
    const split = splitBakeryReceipt(
      [
        "Brötli Lieferdienst",
        "Rechnungsnummer: 2946 04.11.2026",
        "387 Brötchen 0001 0,48 2) 35 % 120,73",
        "1 Biobrötchen 0004 0,85 2) 35 % 0,55",
        "26 Bergsteiger-Brötchen 0005 0,80 2) 35 % 13,52",
        "73 Roggenbrötchen 0007 0,65 2) 35 % 30,83",
        "74 Mohnbrötchen 0008 0,65 2) 35 % 31,27",
        "10 Käsebrötchen gebacken 0011 1,00 2) 35 % 6,50",
        "3 Dinkelbrötchen 0013 0,85 2) 35 % 1,65",
        "3 Schokocroissant 0014 1,95 2) 35 % 3,81",
        "4 Croissant 0017 1,40 2) 35 % 3,64",
        "2 Hörnchen 0018 0,95 2) 35 % 1,24",
        "1 Rosinenbrötchen 0022 1,00 2) 35 % 0,65",
        "1 Schokostreusel 0024 1,60 2) 35 % 1,04",
        "2 Streuselbrötchen 0025 1,30 2) 35 % 1,69",
        "7 Süßes Brötchen 0026 0,95 2) 35 % 4,33",
        "1 Laugenstängchen 0032 1,10 2) 35 % 0,72",
        "1 Laugenbagel mit Sesam 0033 1,30 2) 35 % 0,84",
        "5 Laugenecke 0034 1,50 2) 35 % 4,89",
        "77 Weltmeisterbrötchen 0035 0,85 2) 35 % 42,54",
        "17 Sesambrötchen 0036 0,65 2) 35 % 7,18",
        "4 Sonnenblumenbrot 500g 0121 3,80 2) 35 % 9,88",
        "1 Angebot Brot 0199 1,60 2) 35 % 1,04",
        "7 Laugenbrezel 0620 1,50 2) 35 % 6,82",
        "1 Printenholzkiste 2er 1010 5,00 1) 5,00",
        "16 Kräuterprinten 1045 4,00 2) 25 % 48,00",
        "4 Printenmischung 1046 7,00 2) 25 % 21,00",
        "8 Prinzessprinten 1047 4,20 2) 25 % 25,20",
        "1 Nußprinten dkl. 1051 6,80 2) 25 % 5,10",
        "1 Schokoprinten voll. 1057 5,40 2) 25 % 4,05",
        "2 Delikatessprintenmischung 1063 7,85 2) 25 % 11,78",
        "4 Dinkelprinten 1065 4,65 2) 25 % 13,96",
        "2 Mandel-Nougat 1082 7,80 2) 25 % 11,70",
        "3 2er Holzkiste 1085 5,00 2) 15,00",
        "Rechnungsbetrag € 456,15",
      ].join("\n"),
      456.15,
    )
    assert.ok(split)
    assert.equal(split.broetli, 295.36)
    assert.equal(split.printen, 160.79)
    assert.equal(split.verpackung, 0)
    assert.equal(Math.round((split.broetli + split.printen) * 100) / 100, 456.15)
  })

  it("keeps a Heidbüchel bun-only invoice with a tax mark entirely in Brötli", () => {
    const split = splitBakeryReceipt(
      ["Heidbüchel", "105 Brötchen 0001 0,50 2) 35 % 34,12", "Rechnungsbetrag € 34,12"].join("\n"),
      34.12,
    )
    assert.ok(split)
    assert.equal(split.broetli, 34.12)
    assert.equal(split.printen, 0)
  })

  it("keeps a Heidbüchel Printen-only invoice with boxes and Mandel-Nougat entirely in Printen", () => {
    const split = splitBakeryReceipt(
      [
        "Heidbüchel",
        "1 Printenholzkiste 2er 1010 5,00 1) 5,00",
        "16 Kräuterprinten 1045 4,00 2) 25 % 48,00",
        "2 Mandel-Nougat 1082 7,80 2) 25 % 11,70",
        "3 2er Holzkiste 1085 5,00 2) 15,00",
        "Rechnungsbetrag € 79,70",
      ].join("\n"),
      79.7,
    )
    assert.ok(split)
    assert.equal(split.printen, 79.7)
    assert.equal(split.broetli, 0)
  })

  it("shows the Moss bun portion once in Brötli with the same PDF", () => {
    const split = splitBakeryReceipt(MOSS_MIXED.join("\n"), 320.24)
    assert.ok(split)
    const parts = bakeryReceiptParts(split)
    const expanded = [
      { id: "moss:broetli", date: "2026-11-20", seller: "Moss", category: "broetli", gross: 153.84, fileName: "SR00023222.PDF", invoiceNumber: "SR23222" },
      { id: "moss:printen", date: "2026-11-20", seller: "Moss", category: "printen", gross: 166.4, fileName: "SR00023222.PDF", invoiceNumber: "SR23222" },
      { id: "saved-buns", date: "2026-11-20", seller: "Moss", category: "broetli", gross: 153.84, fileName: "SR00023222.PDF", invoiceNumber: "SR23222" },
    ]
    const shown = collapseSplitReceipts(expanded)
    const broetli = shown.filter((row) => row.category === "broetli")
    assert.equal(broetli.length, 1)
    assert.equal(broetli[0]?.gross, 153.84)
    assert.equal(broetli[0]?.seller, "Moss")
    assert.equal(broetli[0]?.date, "2026-11-20")
    assert.equal(receiptFileId(broetli[0]?.id ?? ""), receiptFileId("moss:printen"))
    assert.equal(parts.some((part) => part.category === "printen" && part.gross === 166.4), true)
    assert.equal(shown.some((row) => row.category === "printen" && row.gross === 320.24), false)
  })
})
