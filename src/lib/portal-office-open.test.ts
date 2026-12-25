import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const passwords = readFileSync(new URL("./b2b-passwords.ts", import.meta.url), "utf8")
const abo = readFileSync(new URL("../app/abo/[token]/page.tsx", import.meta.url), "utf8")
const order = readFileSync(new URL("../app/order/[token]/page.tsx", import.meta.url), "utf8")
const login = readFileSync(new URL("../app/order/login/page.tsx", import.meta.url), "utf8")

describe("office opens the client portal", () => {
  it("lets a signed-in office open a password-protected portal", () => {
    const gate = passwords.slice(passwords.indexOf("export async function portalSessionMatches"))
    const body = gate.slice(0, gate.indexOf("export async function saveB2bPassword"))
    assert.match(body, /hasB2bSession/)
    assert.match(body, /hasOfficeSession/)
  })

  it("keeps the client login page for a visitor without an office session", () => {
    assert.match(abo, /portalSessionMatches/)
    assert.match(abo, /\/order\/login\?next=/)
    assert.match(order, /portalSessionMatches/)
    assert.match(order, /\/order\/login\?next=/)
    assert.match(login, /Anmeldung/)
  })
})
