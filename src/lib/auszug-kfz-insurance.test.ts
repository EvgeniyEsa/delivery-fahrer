import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { AUSZUG_CATEGORY_LABELS, auszugCategory, auszugKfzInsurance } from "./finance-auszug.ts"
import { broetliTaxMonths, broetliTaxRate } from "./combined-tax.ts"
import { gartenTaxRate } from "./garten-tax.ts"
import { printenTaxRate } from "./printen-tax.ts"

const wuertt = {
  counterparty: "WUERTT.VERSICHERG.AG",
  purpose: "car insurance debit",
}

const hukCar = {
  counterparty: "HUK-COBURG-ALLGEMEINE VERSICHERUNG AG",
  purpose: "HUK-COBURG-Allgemeine, KRAFTFAHRT-VERSICHERUNG, FOLGEBEITRAG",
}

describe("Kfz insurance Betriebsausgabe", () => {
  it("treats Württembergische and HUK car insurance as a business expense with VAT 0", () => {
    assert.equal(auszugKfzInsurance(wuertt), true)
    assert.equal(auszugKfzInsurance(hukCar), true)
    assert.equal(auszugKfzInsurance({ counterparty: "Lastschrift WUERTT.VERSICHERG.AG", purpose: "" }), true)
    assert.equal(broetliTaxRate(wuertt), 0)
    assert.equal(broetliTaxRate(hukCar), 0)
    assert.equal(broetliTaxRate(wuertt, "broetli", 7), 0)
    assert.equal(printenTaxRate(wuertt), 0)
    assert.equal(gartenTaxRate(hukCar), 0)
  })

  it("leaves private liability, legal insurance and bakery purchases on their own rates", () => {
    assert.equal(auszugKfzInsurance({ counterparty: "HUK-COBURG-ALLGEMEINE VERSICHERUNG AG", purpose: "PRIVATHAFTPFLICHT-VERS." }), false)
    assert.equal(auszugKfzInsurance({ counterparty: "HUK-COBURG-RECHTSSCHUTZVERSICHERUNG AG", purpose: "RECHTSSCHUTZ-VERS." }), false)
    assert.equal(auszugKfzInsurance({ counterparty: "Generali Deutschland Versicherung AG", purpose: "" }), false)
    assert.equal(broetliTaxRate({ counterparty: "HUK-COBURG-ALLGEMEINE VERSICHERUNG AG", purpose: "PRIVATHAFTPFLICHT-VERS." }), 7)
    assert.equal(broetliTaxRate({ counterparty: "Heidbüchel", purpose: "Brötchen" }), 7)
    assert.equal(broetliTaxRate({ counterparty: "Aral", purpose: "Tankstelle" }), 19)
  })

  it("does not take 7 percent Vorsteuer from the three 2026 Württembergische payments", () => {
    const rows = broetliTaxMonths({
      year: 2026,
      months: [
        { month: "2026-10", income: 0, expenses: 131.12 },
        { month: "2026-11", income: 0, expenses: 786.74 },
        { month: "2026-12", income: 0, expenses: 131.12 },
      ],
      lines: [
        { date: "2026-10-01", signed: -131.12, ...wuertt, column: "lieferung" },
        { date: "2026-11-02", signed: -131.12, ...wuertt, column: "lieferung" },
        { date: "2026-11-02", signed: -655.62, ...hukCar, column: "lieferung" },
        { date: "2026-12-01", signed: -131.12, ...wuertt, column: "lieferung" },
      ],
    })
    assert.equal(rows[0]?.expenseVat7, 0)
    assert.equal(rows[1]?.expenseVat7, 0)
    assert.equal(rows[2]?.expenseVat7, 0)
    assert.equal(rows[0]?.expenseVat19, 0)
    assert.equal(rows[1]?.expenseVat19, 0)
  })

  it("shows Betriebsausgabe and VAT 0 on the Auszug row even when the stored line has no category", () => {
    const line = {
      private: false,
      investment: false,
      printenExpense: false,
      softwareExpense: false,
      ...wuertt,
    }
    assert.equal(auszugCategory(line), "betriebsausgabe")
    assert.equal(AUSZUG_CATEGORY_LABELS.betriebsausgabe, "Betriebsausgabe")
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(select, /betriebsausgabe/)
    assert.match(inbox, /НДС 0/)
    assert.match(inbox, /auszugKfzInsurance/)
  })

  it("keeps the project rule that new car insurance is a business expense with VAT 0", () => {
    const rule = readFileSync(new URL("../../.cursor/rules/finanzbericht-kfz-versicherung.mdc", import.meta.url), "utf8")
    assert.match(rule, /alwaysApply: true/)
    assert.match(rule, /Betriebsausgabe/)
    assert.match(rule, /НДС 0/)
    assert.match(rule, /Württembergische/)
    assert.match(rule, /HUK-Coburg/)
  })
})
