import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { driverPreview, previewName, previewPath } from "./data-scope.ts"

describe("driver preview writes", () => {
  afterEach(() => {
    delete process.env.DRIVER_PREVIEW
  })

  it("keeps production names when the preview flag is off", () => {
    assert.equal(driverPreview(), false)
    assert.equal(previewName("times.json"), "times.json")
    assert.equal(previewName("driver-corrections.json"), "driver-corrections.json")
    assert.equal(previewPath("2026-12-16/moss/1.jpg"), "2026-12-16/moss/1.jpg")
  })

  it("sends confirms, product edits, and note photos away from production", () => {
    process.env.DRIVER_PREVIEW = "1"
    assert.equal(driverPreview(), true)
    assert.equal(previewName("times.json"), "times-preview.json")
    assert.equal(previewName("driver-corrections.json"), "driver-corrections-preview.json")
    assert.equal(previewPath("manifest.json"), "manifest-preview.json")
    assert.equal(previewPath("2026-12-16/moss/1.jpg"), "preview/2026-12-16/moss/1.jpg")
    assert.notEqual(previewName("times.json"), "times.json")
  })
})
