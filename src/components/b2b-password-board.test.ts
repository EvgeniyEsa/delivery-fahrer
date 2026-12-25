import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const board = readFileSync(new URL("./b2b-password-board.tsx", import.meta.url), "utf8")
const b2b = readFileSync(new URL("../app/(dashboard)/b2b-access/page.tsx", import.meta.url), "utf8")
const b2c = readFileSync(new URL("../app/(dashboard)/b2c-access/page.tsx", import.meta.url), "utf8")

describe("cabinet open portal button", () => {
  it("puts Открыть портал on the B2B and B2C cabinet card", () => {
    assert.match(board, /Открыть портал/)
    assert.match(b2b, /B2bPasswordBoard/)
    assert.match(b2c, /B2bPasswordBoard/)
  })

  it("opens the cabinet link from the top right of the card", () => {
    const headerAt = board.indexOf("justify-between")
    const buttonAt = board.indexOf("Открыть портал")
    const loginAt = board.indexOf("Почта или имя для входа")
    assert.ok(headerAt > 0)
    assert.ok(buttonAt > headerAt)
    assert.ok(loginAt > buttonAt)
    const button = board.slice(buttonAt - 420, buttonAt + 40)
    assert.match(button, /href=\{portalHref\}/)
    assert.match(button, /target="_blank"/)
    assert.match(button, /rel="noreferrer"/)
    assert.equal(button.includes('type="submit"'), false)
  })

  it("keeps the portal button off a lookup card and off an empty link", () => {
    const lookup = board.slice(board.indexOf("function LookupCard"), board.indexOf("function PasswordCard"))
    assert.equal(lookup.includes("Открыть портал"), false)
    assert.match(board, /portalHref \? \(/)
    assert.match(board, /cabinetPortalHref\(client\.href\)/)
  })

  it("opens the client portal and does not send the button to the login page", () => {
    const buttonAt = board.indexOf("Открыть портал")
    const button = board.slice(buttonAt - 420, buttonAt + 40)
    assert.match(button, /href=\{portalHref\}/)
    assert.equal(button.includes("/order/login"), false)
    assert.equal(board.includes('href="/order/login"'), false)
    assert.match(b2b, /\/order\/\$\{portal\.token\}/)
    assert.equal(b2b.includes('"/order/login"'), false)
    assert.match(b2c, /\/abo\/\$\{token\}/)
    assert.equal(b2c.includes("/order/login"), false)
  })
})

