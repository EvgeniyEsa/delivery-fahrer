import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const camera = readFileSync(new URL("../components/delivery-proof-camera.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/driver-stop-goods.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")

describe("delivery proof button size", () => {
  it("uses the same compact height as the Waren button on the stop card", () => {
    assert.match(goods, /h-11 w-full/)
    assert.match(camera, /data-delivery-proof/)
    assert.match(camera, /h-11 w-full/)
    assert.match(camera, /height: 44/)
    assert.doesNotMatch(camera, /h-12/)
    assert.doesNotMatch(camera, /h-10 w-10/)
  })

  it("keeps the compact photo button after a saved picture, a reopen, and an offline shot", () => {
    assert.match(camera, /data-delivery-proof-photo/)
    assert.match(camera, /savedSrc/)
    assert.match(camera, /writeLocalProof/)
    assert.match(camera, /h-8 w-8/)
  })

  it("ships the compact button in the driver cache so a refresh loads the new size", () => {
    assert.match(worker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v25/)
  })
})
