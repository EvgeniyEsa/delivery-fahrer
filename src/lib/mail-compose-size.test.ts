import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { mailBodyBoxHeight } from "./mail-compose-size.ts"

describe("mail compose text box", () => {
  it("grows the box to the full letter height", () => {
    assert.equal(mailBodyBoxHeight(312, 160), 312)
    assert.equal(mailBodyBoxHeight(160.2, 160), 161)
  })

  it("keeps a short letter at the usual box height", () => {
    assert.equal(mailBodyBoxHeight(80, 160), 160)
    assert.equal(mailBodyBoxHeight(0, 160), 160)
  })

  it("ignores a broken measurement and keeps the minimum", () => {
    assert.equal(mailBodyBoxHeight(Number.NaN, 160), 160)
    assert.equal(mailBodyBoxHeight(-20, 160), 160)
    assert.equal(mailBodyBoxHeight(200, Number.NaN), 200)
  })

  it("fits the office and Printen compose boxes to the letter and hides the inner scroll", () => {
    const form = readFileSync(new URL("../app/(dashboard)/mail/compose-form.tsx", import.meta.url), "utf8")
    const office = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")
    const printen = readFileSync(new URL("../app/printen/mail/page.tsx", import.meta.url), "utf8")
    assert.match(form, /mailBodyBoxHeight/)
    assert.match(form, /overflow-hidden/)
    assert.match(form, /scrollHeight/)
    assert.doesNotMatch(form, /overflow-y-auto/)
    assert.match(office, /ComposeForm/)
    assert.match(printen, /ComposeForm/)
  })

  it("starts the reply box tall enough to read a long letter and still grows to the full text", () => {
    const form = readFileSync(new URL("../app/(dashboard)/mail/compose-form.tsx", import.meta.url), "utf8")
    const start = form.indexOf('id="mail-body"')
    const box = form.slice(start, form.indexOf("/>", start) + 2)
    assert.match(box, /rows=\{18\}/)
    assert.match(box, /min-h-\[32rem\]/)
    assert.doesNotMatch(box, /max-h-/)
    assert.equal(mailBodyBoxHeight(920, 512), 920)
    assert.equal(mailBodyBoxHeight(180, 512), 512)
  })
})
