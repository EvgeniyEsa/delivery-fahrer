import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { auszugMovedBankLabel, bankBreakdown, columnForBank, detectFinanceBank, gartenTaxLines } from "./finance-bank.ts"

describe("Finanzbericht banks", () => {
  it("reads Commerzbank from the name or the account IBAN and sends it to Lieferung", () => {
    assert.equal(detectFinanceBank("Umsätze Commerzbank", "auszug.pdf"), "commerzbank")
    assert.equal(detectFinanceBank("", "Umsaetze_DE10390400130118440700_EUR.pdf"), "commerzbank")
    assert.equal(columnForBank("commerzbank"), "lieferung")
  })

  it("reads First and Revolut from the bank name", () => {
    assert.equal(detectFinanceBank("Kontoauszug First Bank", "first.csv"), "first")
    assert.equal(columnForBank("first"), "garten")
    assert.equal(detectFinanceBank("Revolut Business statement", "revolut.csv"), "revolut")
    assert.equal(columnForBank("revolut"), "printen")
  })

  it("reads PayPal and sends it to the Brötli column with Commerzbank", () => {
    assert.equal(detectFinanceBank("PayPal Kontoauszug", "paypal.csv"), "paypal")
    assert.equal(detectFinanceBank("", "PayPal-Aktivitaeten.PDF"), "paypal")
    assert.equal(columnForBank("paypal"), "lieferung")
    assert.equal(columnForBank("commerzbank"), "lieferung")
  })

  it("keeps a FYRST statement in Gartenarbeit when some bookings are PayPal", () => {
    const fyrst = [
      "Umsätze",
      "Konto;Filial-/Kontonummer;IBAN;Währung",
      "FYRST BASE;210 0000000 00;DE00123456780000000000;EUR",
      "Buchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;Betrag",
      "21.10.2026;21.10.2026;SEPA Lastschrift;PayPal Europe S.a.r.l. et Cie S.C.A;Einkauf;-14,97",
    ].join("\n")
    assert.equal(detectFinanceBank(fyrst, "Kontoumsaetze_210_0000000_00.csv"), "first")
    assert.equal(columnForBank("first"), "garten")
    const commerzbank = "Umsätze Commerzbank\nPayPal Europe Lastschrift -10,00"
    assert.equal(detectFinanceBank(commerzbank, "umsaetze.csv"), "commerzbank")
  })

  it("leaves an unknown bank for a manual choice", () => {
    assert.equal(detectFinanceBank("Sparkasse Aachen Umsätze", "sparkasse.csv"), null)
  })

  it("keeps private First purchases out of the Gartenarbeit tax lines", () => {
    const lines = [
      { date: "2025-03-01", signed: -40, column: "garten" as const, private: false },
      { date: "2025-03-02", signed: -18, column: "garten" as const, private: true },
      { date: "2025-03-03", signed: -12, column: "lieferung" as const },
    ]
    assert.deepEqual(
      gartenTaxLines(lines, 2025).map((line) => line.signed),
      [-40],
    )
    const split = bankBreakdown(lines, 2025)
    const garten = split.find((row) => row.bank === "first")
    assert.equal(garten?.outflow, 40)
    assert.equal(garten?.privateOut, 18)
  })

  it("keeps a manually marked deposit out of bank income and shows it as investment", () => {
    const split = bankBreakdown(
      [
        { date: "2026-07-28", signed: 49.33, column: "printen" as const, bank: "revolut" as const, counterparty: "Google Pay Einzahlung von *6504", purpose: "Google Pay", investment: true },
        { date: "2026-09-26", signed: 100, column: "printen" as const, bank: "revolut" as const, counterparty: "Zahlung von EVGENII ESAULKO", purpose: "Zahlung", investment: true },
        { date: "2026-12-14", signed: 2985.69, column: "printen" as const, bank: "revolut" as const, counterparty: "Amazon Payments", purpose: "Auszahlung" },
        { date: "2026-12-21", signed: 9.52, column: "printen" as const, bank: "revolut" as const, counterparty: "Zahlung von EBAY S.A.R.L.", purpose: "Auszahlung" },
        { date: "2026-10-11", signed: -6.19, column: "printen" as const, bank: "revolut" as const, counterparty: "DHL", purpose: "DHL" },
      ],
      2026,
    )
    const revolut = split.find((row) => row.bank === "revolut")
    assert.equal(revolut?.inflow, 2995.21)
    assert.equal(revolut?.investment, 149.33)
    assert.equal(revolut?.outflow, 6.19)
    assert.equal(revolut?.net, 2989.02)
  })

  it("keeps PayPal totals apart from Commerzbank in the same column", () => {
    const split = bankBreakdown(
      [
        { date: "2025-04-01", signed: -20, column: "lieferung", bank: "commerzbank" },
        { date: "2025-04-02", signed: -7, column: "lieferung", bank: "paypal" },
        { date: "2025-04-03", signed: 15, column: "lieferung" },
      ],
      2025,
    )
    const commerzbank = split.find((row) => row.bank === "commerzbank")
    const paypal = split.find((row) => row.bank === "paypal")
    assert.equal(commerzbank?.outflow, 20)
    assert.equal(commerzbank?.inflow, 15)
    assert.equal(paypal?.outflow, 7)
    assert.equal(paypal?.inflow, 0)
    assert.equal(paypal?.column, "lieferung")
  })

  it("names Commerzbank in the bank column when that debit is shown in Printen", () => {
    const line = { date: "2026-12-01", signed: -46.41, bank: "commerzbank" as const, column: "lieferung" as const, printenExpense: true }
    assert.equal(auszugMovedBankLabel(line, "printen"), "Commerzbank")
    assert.equal(auszugMovedBankLabel(line, "lieferung"), "")
    assert.equal(auszugMovedBankLabel({ ...line, bank: "revolut", printenExpense: false, column: "printen" }, "printen"), "")
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /auszugMovedBankLabel\(line, column\)/)
    assert.match(inbox, /auszugShownBankLabel\(line, column\)/)
    assert.match(inbox, /data-auszug-source-bank/)
  })

  it("keeps only the column bank and does not offer the other banks", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(inbox, /readFinanceAuszug/)
    assert.match(inbox, /confirmFinanceAuszug/)
    assert.match(inbox, /Подтвердить/)
    assert.match(inbox, /formData.set\("column", column\)/)
    assert.equal(inbox.includes("<select"), false)
    assert.equal(inbox.includes("Lieferung — Commerzbank"), false)
    assert.equal(inbox.includes("Gartenarbeit — First"), false)
    assert.equal(inbox.includes("Printen — Revolut"), false)
    assert.equal(inbox.includes("Банк не распознан"), false)
    assert.equal(inbox.includes("Выберите колонку"), false)
    assert.match(inbox, /Этот файл не для этой колонки/)
    assert.equal(inbox.includes("Commerzbank идёт в Lieferung"), false)
    assert.equal(inbox.includes("Файл банка"), false)
    assert.equal(inbox.includes("Если банк не распознан, колонку выбирают вручную"), false)
    assert.equal(inbox.includes("Запись начинается после подтверждения"), false)
    assert.match(page, /data-finance-banks/)
    assert.match(page, /bankBreakdown/)
    assert.match(page, /column="garten"/)
    assert.match(page, /column="printen"/)
    const banks = readFileSync(new URL("./finance-bank.ts", import.meta.url), "utf8")
    assert.match(inbox, /data-bank-mark/)
    assert.match(inbox, /FINANCE_BANK_MARK/)
    assert.match(banks, /\/finance\/commerzbank\.svg/)
    assert.match(banks, /\/finance\/first-bank\.svg/)
    assert.match(banks, /\/finance\/revolut\.svg/)
    assert.match(inbox, /object-contain/)
    assert.equal(inbox.includes("object-cover"), false)
    assert.equal(inbox.includes("commerzbank.png"), false)
    assert.equal(inbox.includes("Datei auswählen"), false)
    assert.match(banks, /\/finance\/paypal\.svg/)
    assert.match(inbox, /column === "lieferung"/)
    assert.equal(inbox.includes("paypal.png"), false)
    assert.equal(inbox.includes("lg:grid-cols-4"), false)
    const expand = readFileSync(new URL("./finance-expand.ts", import.meta.url), "utf8")
    assert.match(expand, /lg:grid-cols-3/)
    assert.equal(page.includes("column=\"paypal\""), false)
    const commerzbank = readFileSync(new URL("../../public/finance/commerzbank.svg", import.meta.url), "utf8")
    const fyrst = readFileSync(new URL("../../public/finance/first-bank.svg", import.meta.url), "utf8")
    const revolut = readFileSync(new URL("../../public/finance/revolut.svg", import.meta.url), "utf8")
    const paypal = readFileSync(new URL("../../public/finance/paypal.svg", import.meta.url), "utf8")
    assert.match(commerzbank, /viewBox="0 0 24 24"/)
    assert.match(commerzbank, /#FFCC00/)
    assert.match(fyrst, /FYRST|M0\.153367 6\.74784/)
    assert.match(fyrst, /#d2ffd6/)
    assert.match(revolut, /aria-label="Revolut"/)
    assert.match(revolut, /viewBox="0 0 1 1"/)
    assert.match(revolut, /data:image\/png;base64,/)
    assert.equal(revolut.includes("145 32"), false)
    assert.match(paypal, /<svg[\s>]/)
    assert.match(paypal, /viewBox=/)
    assert.match(paypal, /#003087/)
    assert.match(paypal, /#0070e0|#009cde/)
    assert.equal(paypal.includes("data:image/png"), false)
    assert.match(inbox, /h-10 w-10 shrink-0 object-contain/)
    assert.equal(inbox.includes("w-28"), false)
    assert.match(inbox, /FINANCE_BANKS\[bank\]\.label|FINANCE_BANKS\.paypal\.label/)
    assert.match(banks, /Commerzbank/)
    assert.match(banks, /First Bank/)
    assert.match(banks, /Revolut/)
    assert.match(banks, /PayPal/)
    assert.match(inbox, /bankFitsColumn/)
  })
})
