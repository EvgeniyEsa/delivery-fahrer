import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { AUSZUG_CATEGORY_HELP } from "./auszug-category-help.ts"
import { AUSZUG_CATEGORY_LABELS } from "./finance-auszug.ts"

describe("Auszug category help", () => {
  it("explains every category in German", () => {
    assert.deepEqual(
      AUSZUG_CATEGORY_HELP.map((row) => row.id),
      ["", "investment", "private", "printen", "broetli", "software", "betriebsausgabe", "storno"],
    )
    for (const row of AUSZUG_CATEGORY_HELP) {
      assert.equal(row.label, AUSZUG_CATEGORY_LABELS[row.id])
      assert.equal(row.text.length > 0, true)
    }
    assert.equal(AUSZUG_CATEGORY_HELP.find((row) => row.id === "broetli")?.text, "Ausgabe für die Lieferung von Brötli-Brötchen an Kunden.")
    assert.equal(AUSZUG_CATEGORY_HELP.find((row) => row.id === "betriebsausgabe")?.text, "Gewöhnliche betriebliche Ausgabe.")
    assert.equal(AUSZUG_CATEGORY_HELP.find((row) => row.id === "printen")?.text, "Ausgabe für Printen.")
    assert.equal(AUSZUG_CATEGORY_HELP.find((row) => row.id === "storno")?.text, "Rückbuchung oder Rückerstattung.")
    assert.equal(AUSZUG_CATEGORY_HELP.find((row) => row.id === "")?.text, "Sonstiges, ohne besondere Kategorie.")
  })

  it("puts an info button next to the category select on Finanzbericht", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const select = readFileSync(new URL("../components/auszug-category-select.tsx", import.meta.url), "utf8")
    const help = readFileSync(new URL("../components/auszug-category-help.tsx", import.meta.url), "utf8")
    assert.match(inbox, /AuszugCategorySelect id=\{line\.id\} line=\{line\} help/)
    assert.match(select, /AuszugCategoryHelp/)
    assert.match(inbox, /Категория/)
    assert.match(help, /data-auszug-category-info/)
    assert.match(help, /role="dialog"/)
    assert.match(help, /AUSZUG_CATEGORY_HELP/)
    assert.match(help, /Kategorien/)
  })
})
