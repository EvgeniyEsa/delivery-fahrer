import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { portalAccessCopy } from "./portal-access-copy.ts"

const board = readFileSync(new URL("../components/b2b-password-board.tsx", import.meta.url), "utf8")
const b2b = readFileSync(new URL("../app/(dashboard)/b2b-access/page.tsx", import.meta.url), "utf8")
const b2c = readFileSync(new URL("../app/(dashboard)/b2c-access/page.tsx", import.meta.url), "utf8")

describe("portal link copy", () => {
  it("puts the link, email, password and guide into one clipboard text", () => {
    const text = portalAccessCopy({
      href: "https://order.broetli.com/abo/token",
      login: "kunde@example.com",
      password: "geheim123",
      guide: "Wählen Sie eine Bäckerei.",
    })
    assert.equal(
      text,
      "Link\nhttps://order.broetli.com/abo/token\n\nAnmeldung\nkunde@example.com\n\nPasswort\ngeheim123\n\nWählen Sie eine Bäckerei.",
    )
  })

  it("keeps the link when email, password or guide is still empty", () => {
    assert.equal(
      portalAccessCopy({
        href: "https://order.broetli.com/order/token",
        login: "",
        password: "",
        guide: "",
      }),
      "Link\nhttps://order.broetli.com/order/token",
    )
  })

  it("copies that full text from the portal link button on B2B and B2C cards", () => {
    assert.match(board, /portalAccessCopy/)
    assert.match(board, /Копировать ссылку/)
    assert.match(board, /copyText\(\s*portalAccessCopy\(/)
    assert.doesNotMatch(board, /copyText\(client\.href, "link"/)
    assert.match(b2b, /B2bPasswordBoard/)
    assert.match(b2c, /B2bPasswordBoard/)
    assert.match(b2b, /guide:/)
    assert.match(b2c, /guide:/)
  })
})
