import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const planner = readFileSync(new URL("./delivery-planner.tsx", import.meta.url), "utf8")
const editor = readFileSync(new URL("./route-stop-editor.tsx", import.meta.url), "utf8")
const driver = readFileSync(new URL("./driver-list.tsx", import.meta.url), "utf8")

describe("open and closed route cards", () => {
  it("splits a mixed office card only while it is closed", () => {
    assert.match(planner, /closedBakeryCardFill\(cardBakeries, openId !== stop\.id\)/)
    assert.equal(planner.includes("bakeryCardFill(cardBakeries)"), false)
  })

  it("paints each open office row with its own bakery color", () => {
    assert.match(editor, /BAKERY_COLOR\[row\.bakery\]/)
    assert.match(editor, /row\.addition/)
    assert.match(editor, /bg-amber-300/)
  })

  it("keeps the driver split on the closed card and bakery colors on the open rows", () => {
    assert.match(driver, /group-open:\[background-image:none\]/)
    assert.match(driver, /tintRows=\{!cardBakery\}/)
    assert.match(driver, /BAKERY_COLOR\[item\.bakery\]/)
  })
})
