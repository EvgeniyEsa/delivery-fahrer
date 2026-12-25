import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { cabinetPortalHref } from "./cabinet-portal-href.ts"

const board = readFileSync(new URL("../components/b2b-password-board.tsx", import.meta.url), "utf8")

describe("cabinet portal href", () => {
  it("keeps the client portal and drops the login page", () => {
    assert.equal(
      cabinetPortalHref("https://order.broetli.com/order/cabinet-token"),
      "https://order.broetli.com/order/cabinet-token",
    )
    assert.equal(
      cabinetPortalHref("https://order.broetli.com/abo/cabinet-token"),
      "https://order.broetli.com/abo/cabinet-token",
    )
    assert.equal(cabinetPortalHref("https://order.broetli.com/order/login"), "")
    assert.equal(cabinetPortalHref("https://order.broetli.com/order/login?next=cabinet-token"), "")
    assert.equal(cabinetPortalHref("https://example.com/order/cabinet-token"), "")
    assert.equal(cabinetPortalHref(""), "")
  })

  it("uses the same portal href for the button and the card link", () => {
    const buttonAt = board.indexOf("Открыть портал")
    const button = board.slice(buttonAt - 500, buttonAt + 40)
    assert.match(button, /href=\{portalHref\}/)
    assert.equal(button.includes("/order/login"), false)
    const linkAt = board.indexOf("break-all")
    const link = board.slice(linkAt - 280, linkAt + 220)
    assert.match(link, /href=\{portalHref\}/)
    assert.match(link, /\{portalHref\}/)
  })
})
