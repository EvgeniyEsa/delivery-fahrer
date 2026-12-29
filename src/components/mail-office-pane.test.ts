import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const pane = readFileSync(new URL("./mail-office-pane.tsx", import.meta.url), "utf8")
const printen = readFileSync(new URL("../app/printen/mail/page.tsx", import.meta.url), "utf8")
const office = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")

describe("office mail opens under the selected letter on a phone", () => {
  it("puts the opened letter immediately under the selected row on a narrow screen", () => {
    const listAt = pane.indexOf('data-mail-list=""')
    const rowAt = pane.indexOf("onClick={() => openLetter(row)}")
    const inlineAt = pane.indexOf("data-mail-preview-inline")
    const sideAt = pane.indexOf('data-mail-preview=""')
    assert.ok(listAt >= 0)
    assert.ok(rowAt > listAt)
    assert.ok(inlineAt > rowAt)
    assert.ok(sideAt > inlineAt)
    assert.match(pane, /data-mail-preview-inline[\s\S]*lg:hidden/)
    assert.match(pane, /key === openKey/)
    const listBlock = pane.slice(listAt, sideAt)
    assert.match(listBlock, /data-mail-preview-inline/)
    assert.equal(listBlock.includes("Выберите письмо слева."), false)
  })

  it("keeps the desktop letter beside the list", () => {
    assert.match(pane, /lg:grid-cols-\[minmax\(16rem,22rem\)_minmax\(0,1fr\)\]/)
    assert.match(pane, /data-mail-preview=""[\s\S]*hidden[\s\S]*lg:block/)
    assert.match(office, /MailOfficePane/)
  })

  it("closes the opened letter and restores the same scroll place", () => {
    assert.match(pane, /data-mail-letter-close/)
    assert.match(pane, /Закрыть/)
    assert.match(pane, /closeLetter/)
    assert.match(pane, /readMailScroll/)
    assert.match(pane, /writeMailScroll/)
    assert.match(pane, /shouldRememberMailScroll/)
    const close = pane.slice(pane.indexOf("function closeLetter"), pane.indexOf("function closeLetter") + 420)
    assert.match(close, /setOpenKey\(null\)/)
    assert.match(pane, /writeMailScroll\(/)
  })

  it("does not jump to the bottom of the whole list when a letter opens", () => {
    assert.equal(pane.includes("scrollIntoView"), false)
    assert.equal(pane.includes('block: "end"'), false)
  })

  it("lets the phone list grow with the page instead of locking it to 70vh", () => {
    assert.match(pane, /lg:max-h-\[70vh\]/)
    assert.match(pane, /lg:overflow-y-auto/)
    assert.equal(/className="flex max-h-\[70vh\] flex-col overflow-y-auto"/.test(pane), false)
  })

  it("leaves Taras printen mail on the old pane", () => {
    assert.match(printen, /MailPane/)
    assert.equal(printen.includes("MailOfficePane"), false)
    assert.equal(printen.includes("data-mail-preview-inline"), false)
  })
})
