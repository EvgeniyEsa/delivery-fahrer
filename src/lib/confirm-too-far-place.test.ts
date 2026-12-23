import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { confirmTooFarPlace } from "./confirm-too-far.ts"

const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

describe("Bestätigen closer modal sits on the confirm button", () => {
  it("places the modal button on the same spot as Bestätigen", () => {
    assert.deepEqual(
      confirmTooFarPlace({ top: 640, left: 16, width: 358, height: 48 }),
      { top: 640, left: 16, width: 358, height: 48 },
    )
    assert.equal(confirmTooFarPlace(null), null)
  })

  it("opens the closer modal at the bottom on the Bestätigen button, not at the top of the screen", () => {
    const dialog = button.slice(
      button.indexOf("function ConfirmTooFarDialog"),
      button.indexOf("export function openAfterDelivery"),
    )
    assert.match(dialog, /confirmTooFarPlace|data-confirm-too-far-anchor/)
    assert.match(dialog, /getBoundingClientRect/)
    assert.doesNotMatch(dialog, /items-start/)
    assert.doesNotMatch(dialog, /pt-10/)
    assert.match(dialog, /t\("cancel"\)/)
    assert.match(button, /data-confirm=""/)
  })

  it("keeps the same modal place after a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.deepEqual(
      confirmTooFarPlace({ top: 12, left: 8, width: 300, height: 48 }),
      { top: 12, left: 8, width: 300, height: 48 },
    )
    assert.match(goods, /watchPosition/)
    assert.match(list, /CustomerStopActions/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*ConfirmStopButton|ConfirmStopButton.*b2b/i)
  })

  it("loads the lower closer modal with the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v38/)
  })
})
