import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { rateButtonLabel } from "./saved-rate-button.ts"

describe("saved rate button", () => {
  it("shows saved when the field still holds the stored rate", () => {
    assert.equal(rateButtonLabel("14", "14"), "Сохранено")
    assert.equal(rateButtonLabel("0,2", "0.2"), "Сохранено")
    assert.equal(rateButtonLabel("0,2", "0,2"), "Сохранено")
  })

  it("asks to save again after the value changes", () => {
    assert.equal(rateButtonLabel("14", "15"), "Сохранить ставку")
    assert.equal(rateButtonLabel("0,2", "0,3"), "Сохранить ставку")
    assert.equal(rateButtonLabel("14", ""), "Сохранить ставку")
  })

  it("keeps save on the button when no rate is stored yet", () => {
    assert.equal(rateButtonLabel("", ""), "Сохранить ставку")
    assert.equal(rateButtonLabel("", "14"), "Сохранить ставку")
  })

  it("puts the saved label on both rate buttons of the pay page", () => {
    const page = readFileSync(new URL("../app/(dashboard)/drivers/[id]/pay/page.tsx", import.meta.url), "utf8")
    const form = readFileSync(new URL("../components/driver-rate-form.tsx", import.meta.url), "utf8")
    const labels = readFileSync(new URL("./saved-rate-button.ts", import.meta.url), "utf8")
    assert.match(page, /DriverRateForm/)
    assert.match(page, /saveDriverRate/)
    assert.match(page, /saveWearRate/)
    assert.match(labels, /Сохранено/)
    assert.match(labels, /Сохранить ставку/)
    assert.match(form, /rateButtonLabel/)
  })
})
