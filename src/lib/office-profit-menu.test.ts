import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"

const root = new URL("../", import.meta.url)

function source(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

describe("office profit menu", () => {
  it("removes Чистая прибыль and Прибыль Printen from the office sidebar", () => {
    const sidebar = source("components/app-sidebar.tsx")
    assert.equal(sidebar.includes("Чистая прибыль"), false)
    assert.equal(sidebar.includes("Прибыль Printen"), false)
    assert.equal(sidebar.includes('href: "/profit"'), false)
    assert.equal(sidebar.includes('href: "/ledger/profit"'), false)
    assert.match(sidebar, /href: "\/finance"/)
    assert.match(sidebar, /href: "\/ledger"/)
  })

  it("removes the office profit pages so the old addresses no longer open", () => {
    assert.equal(existsSync(new URL("app/(dashboard)/profit/page.tsx", root)), false)
    assert.equal(existsSync(new URL("app/(dashboard)/profit/actions.ts", root)), false)
    assert.equal(existsSync(new URL("app/(dashboard)/ledger/profit/page.tsx", root)), false)
    assert.equal(existsSync(new URL("components/profit-quarter-view.tsx", root)), false)
    assert.equal(existsSync(new URL("components/profit-upload.tsx", root)), false)
  })

  it("keeps the Printen portal profit page and Finanzbericht", () => {
    assert.equal(existsSync(new URL("app/printen/profit/page.tsx", root)), true)
    assert.equal(existsSync(new URL("app/(dashboard)/finance/page.tsx", root)), true)
    assert.match(source("components/printen-portal-nav.tsx"), /href="\/printen\/profit"/)
  })
})
