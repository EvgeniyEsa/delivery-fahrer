import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { normalizeCabinetLogin } from "./cabinet-login.ts"

describe("cabinet login", () => {
  it("keeps a full email address", () => {
    assert.equal(normalizeCabinetLogin("  Info@Baeckerei-Moss.de "), "info@baeckerei-moss.de")
  })

  it("accepts a client name when there is no email", () => {
    assert.equal(normalizeCabinetLogin("Ralf Schumacher"), "ralf schumacher")
    assert.equal(normalizeCabinetLogin("  missionshaus "), "missionshaus")
  })

  it("rejects an empty value and a broken email", () => {
    assert.equal(normalizeCabinetLogin(""), "")
    assert.equal(normalizeCabinetLogin("   "), "")
    assert.equal(normalizeCabinetLogin("ralf@"), "")
    assert.equal(normalizeCabinetLogin("a"), "")
  })

  it("lets the office card and the customer login take a name as well as an email", () => {
    const board = readFileSync(new URL("../components/b2b-password-board.tsx", import.meta.url), "utf8")
    const form = readFileSync(new URL("../components/b2b-login-form.tsx", import.meta.url), "utf8")
    const passwords = readFileSync(new URL("./b2b-passwords.ts", import.meta.url), "utf8")
    assert.match(board, /Почта или имя для входа/)
    assert.match(board, /type="text"/)
    assert.equal(board.includes('type={nameLogin ? "text" : "email"}'), false)
    assert.match(form, /E-Mail oder Name/)
    assert.match(passwords, /normalizeCabinetLogin/)
  })
})
