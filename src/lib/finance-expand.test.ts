import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  FINANCE_OPEN_COOKIE,
  financeColumnShown,
  financeColumnsClass,
  financeOpenCookie,
  nextFinanceOpen,
  rememberedFinanceOpen,
} from "./finance-expand.ts"

describe("Finanzbericht column expand", () => {
  it("opens one column and closes it on the second press", () => {
    assert.equal(nextFinanceOpen(null, "printen"), "printen")
    assert.equal(nextFinanceOpen("printen", "printen"), null)
    assert.equal(nextFinanceOpen("printen", "lieferung"), "lieferung")
    assert.equal(nextFinanceOpen("garten", "garten"), null)
  })

  it("shows only the opened column and keeps all three when none is open", () => {
    assert.equal(financeColumnShown(null, "lieferung"), true)
    assert.equal(financeColumnShown(null, "garten"), true)
    assert.equal(financeColumnShown(null, "printen"), true)
    assert.equal(financeColumnShown("printen", "printen"), true)
    assert.equal(financeColumnShown("printen", "lieferung"), false)
    assert.equal(financeColumnShown("printen", "garten"), false)
    assert.equal(financeColumnShown("lieferung", "garten"), false)
    assert.equal(financeColumnShown("garten", "printen"), false)
  })

  it("gives the opened column the full width and keeps three columns otherwise", () => {
    assert.match(financeColumnsClass(null), /lg:grid-cols-3/)
    assert.match(financeColumnsClass(null), /min-w-0/)
    assert.match(financeColumnsClass(null), /max-w-full/)
    assert.equal(financeColumnsClass(null).includes("grid-cols-1"), false)
    assert.match(financeColumnsClass("lieferung"), /grid-cols-1/)
    assert.equal(financeColumnsClass("lieferung").includes("lg:grid-cols-3"), false)
    assert.match(financeColumnsClass("garten"), /w-full/)
    assert.match(financeColumnsClass("printen"), /w-full/)
  })

  it("puts Раскрыть on Brötli, Gartenarbeit and Brötli Printen", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const columns = readFileSync(new URL("../components/finance-columns.tsx", import.meta.url), "utf8")
    assert.match(page, /FinanceExpand/)
    assert.match(page, /FinanceColumns/)
    assert.match(page, /FinanceColumnHead/)
    assert.match(page, /column="lieferung"/)
    assert.match(page, /column="garten"/)
    assert.match(page, /column="printen"/)
    assert.match(columns, /Раскрыть/)
    assert.match(columns, /Свернуть/)
    assert.match(columns, /data-finance-expand/)
    assert.match(columns, /financeColumnShown/)
    assert.equal(columns.includes("paypal"), false)
  })

  it("keeps the last opened column after a page refresh", () => {
    assert.equal(rememberedFinanceOpen("printen"), "printen")
    assert.equal(rememberedFinanceOpen("lieferung"), "lieferung")
    assert.equal(rememberedFinanceOpen("garten"), "garten")
    assert.equal(rememberedFinanceOpen(""), null)
    assert.equal(rememberedFinanceOpen("all"), null)
    assert.equal(rememberedFinanceOpen("paypal"), null)
    assert.match(financeOpenCookie("printen"), new RegExp(`${FINANCE_OPEN_COOKIE}=printen`))
    assert.match(financeOpenCookie(null), new RegExp(`${FINANCE_OPEN_COOKIE}=`))
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const columns = readFileSync(new URL("../components/finance-columns.tsx", import.meta.url), "utf8")
    assert.match(page, /FINANCE_OPEN_COOKIE/)
    assert.match(page, /rememberedFinanceOpen/)
    assert.match(page, /initialOpen=/)
    assert.match(columns, /initialOpen/)
    assert.match(columns, /financeOpenCookie/)
    assert.match(columns, /document\.cookie/)
  })
})
