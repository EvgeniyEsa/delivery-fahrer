import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("Office mail overlay", () => {
  it("opens office mail over the main sidebar and keeps a close control", () => {
    const page = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")
    const pane = readFileSync(new URL("../components/mail-office-pane.tsx", import.meta.url), "utf8")
    const printen = readFileSync(new URL("../app/printen/mail/page.tsx", import.meta.url), "utf8")
    assert.match(page, /data-mail-overlay/)
    assert.match(page, /fixed inset-0/)
    assert.match(page, /data-mail-close/)
    assert.match(page, /href="\/dashboard"/)
    assert.match(pane, /data-mail-close/)
    assert.match(pane, /Закрыть почту/)
    assert.match(pane, /href="\/dashboard"/)
    assert.equal(printen.includes("data-mail-overlay"), false)
    assert.equal(printen.includes("data-mail-close"), false)
  })

  it("keeps the office mail folders, list and preview inside the overlay", () => {
    const page = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")
    const overlayAt = page.indexOf("data-mail-overlay")
    const foldersAt = page.indexOf("data-mail-folders")
    const closeAt = page.indexOf("data-mail-close")
    assert.equal(overlayAt >= 0 && foldersAt > overlayAt && closeAt > overlayAt, true)
    assert.match(page, /data-mail-layout/)
    assert.match(page, /data-mail-list/)
    assert.match(page, /data-mail-preview/)
  })
})
