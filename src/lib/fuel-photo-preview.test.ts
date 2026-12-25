import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("fuel photo preview", () => {
  it("opens the fuel photo over the page, centered on the full screen", () => {
    const page = readFileSync(new URL("../app/(dashboard)/drivers/[id]/pay/page.tsx", import.meta.url), "utf8")
    const preview = readFileSync(new URL("../components/fuel-photo-preview.tsx", import.meta.url), "utf8")
    assert.match(page, /FuelPhotoPreview/)
    assert.doesNotMatch(page, /href=\{`\/driver-fuel\?day=\$\{row\.day\}`\}/)
    assert.match(preview, /fixed inset-0/)
    assert.match(preview, /items-center justify-center/)
    assert.match(preview, /\/driver-fuel\?day=/)
    assert.match(preview, /max-h-full max-w-full/)
  })

  it("closes the preview when the empty field around the photo is pressed", () => {
    const preview = readFileSync(new URL("../components/fuel-photo-preview.tsx", import.meta.url), "utf8")
    assert.match(preview, /onClick=\{\(\) => setOpen\(false\)\}/)
    assert.match(preview, /stopPropagation/)
  })
})
