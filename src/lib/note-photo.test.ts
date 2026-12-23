import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("bakery note and receipt photo", () => {
  it("opens a bakery note photo in a viewer that stays open", () => {
    const viewer = readFileSync(new URL("../components/note-photo.tsx", import.meta.url), "utf8")
    const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
    const archive = readFileSync(new URL("../components/bakery-note-archive.tsx", import.meta.url), "utf8")
    assert.match(viewer, /createPortal/)
    assert.match(viewer, /document\.body/)
    assert.match(viewer, /data-note-photo-viewer/)
    assert.match(viewer, /Закрыть|closeLabel/)
    assert.equal(viewer.includes("onClick={() => setOpen(false)}"), true)
    assert.equal(/data-note-photo-viewer=""[\s\S]{0,40}onClick/.test(viewer), false)
    assert.match(camera, /NotePhoto/)
    assert.equal(camera.includes('target="_blank"'), false)
    assert.match(archive, /NotePhoto/)
    assert.equal(archive.includes('target="_blank"'), false)
  })

  it("keeps a receipt photo open until it is closed on purpose", () => {
    const preview = readFileSync(new URL("../components/finance-preview.tsx", import.meta.url), "utf8")
    assert.match(preview, /createPortal/)
    assert.match(preview, /document\.body/)
    assert.match(preview, /data-finance-viewer/)
    assert.match(preview, /Закрыть/)
    assert.match(preview, /onClick=\{\(\) => setOpen\(false\)\}/)
    assert.equal(preview.includes("onClick={() => setOpen(false)}\n            >"), false)
  })
})
