import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { deliveryProofPressAction, deliveryProofShown } from "./delivery-proof-key.ts"
import { driverPhrase } from "./driver-phrases.ts"

const camera = readFileSync(new URL("../components/delivery-proof-camera.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const bakery = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

describe("saved delivery photo opens for viewing", () => {
  it("opens the saved picture and uses the camera only when no photo is stored", () => {
    assert.equal(deliveryProofPressAction(true), "view")
    assert.equal(deliveryProofPressAction(false), "camera")
    assert.match(camera, /deliveryProofPressAction/)
    assert.match(camera, /data-delivery-proof-viewer/)
    assert.match(camera, /setViewing\(true\)|viewing/)
    assert.doesNotMatch(camera, /onClick=\{\(\) => inputRef\.current\?\.click\(\)\}/)
  })

  it("keeps a saved photo visible for the next driver, including morning collection", () => {
    assert.equal(deliveryProofShown({ onRoad: false, hasPhoto: true }), true)
    assert.equal(deliveryProofShown({ onRoad: false, hasPhoto: false }), false)
    assert.equal(deliveryProofShown({ onRoad: true, hasPhoto: false }), true)
    assert.equal(deliveryProofShown({ onRoad: true, hasPhoto: true }), true)
    assert.match(camera, /deliveryProofShown/)
    assert.match(camera, /savedSrc/)
    assert.match(camera, /readLocalProof/)
    assert.match(list, /proofs\[stop\.id\]/)
  })

  it("lets another driver look at the drop-off photo after a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.equal(deliveryProofPressAction(true), "view")
    assert.match(goods, /watchPosition/)
    assert.match(list, /CustomerStopActions/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(bakery, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*DeliveryProofCamera|DeliveryProofCamera.*b2b/i)
    assert.match(camera, /writeLocalProof/)
    assert.match(camera, /navigator\.onLine/)
    assert.match(camera, /stopPropagation/)
  })

  it("keeps retaking optional from the viewer and names the close button", () => {
    assert.match(camera, /capture="environment"/)
    assert.match(camera, /photoRetake|anotherPhoto/)
    assert.match(camera, /t\("cancel"\)|photoClose/)
    assert.equal(driverPhrase("de", "photoPlace"), "Foto vom Ablageort")
    assert.equal(driverPhrase("ru", "photoPlace"), "Фото места")
    assert.equal(driverPhrase("ru", "photoRetake"), "Сфотографировать заново")
    assert.equal(driverPhrase("de", "photoRetake"), "Neu fotografieren")
  })

  it("loads the photo viewer with the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v38/)
  })
})
