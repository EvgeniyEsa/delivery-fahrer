import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { SUMMARY_ZEBRA, summaryRowTone } from "./summary-zebra.ts"

const root = new URL("../../", import.meta.url)

function read(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

describe("summary zebra rows", () => {
  it("paints the first date row white and the next gray", () => {
    assert.equal(summaryRowTone(0), "white")
    assert.equal(summaryRowTone(1), "gray")
    assert.equal(summaryRowTone(2), "white")
  })

  it("keeps the white and gray rule in the stylesheet", () => {
    const css = read("src/app/globals.css")
    assert.match(css, /table\.summary-zebra tbody tr:nth-child\(odd\)/)
    assert.match(css, /table\.summary-zebra tbody tr:nth-child\(even\)/)
    assert.match(css, /#f4f4f5/)
    assert.match(css, /#ffffff/)
  })

  it("marks the summary tables with the zebra class", () => {
    const files = [
      "src/components/order-summary.tsx",
      "src/components/driver-prefs.tsx",
      "src/components/month-order-table.tsx",
      "src/components/auszug-inbox.tsx",
      "src/app/(dashboard)/finance/page.tsx",
      "src/components/finance-amazon-result.tsx",
      "src/components/amazon-order-table.tsx",
      "src/components/orders-table.tsx",
      "src/components/subscriber-board.tsx",
      "src/components/exceptions-board.tsx",
      "src/components/profit-quarter-view.tsx",
    ]
    for (const file of files) {
      assert.match(read(file), new RegExp(SUMMARY_ZEBRA), file)
    }
  })
})
