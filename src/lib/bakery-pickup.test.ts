import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  activePickupBakery,
  bakeryKeysTaken,
  bakeryPickupReady,
  keysForBakery,
  stopFullyCollected,
} from "./bakery-pickup.ts"
import { stopButton } from "./driver-action.ts"

const heid = "Heidbüchel|H6|Vitalstängchen|main|0"
const kock = "Kockartz|K64|Winzerbrötchen|main|5"
const marien = "Heidbüchel|H1|Brötchen|main|0"

describe("pickup of one bakery on a mixed stop", () => {
  it("lets Heidbüchel close when only its lines are taken", () => {
    const keys = [heid, kock]
    assert.deepEqual(keysForBakery(keys, "Heidbüchel"), [heid])
    assert.equal(bakeryKeysTaken(keys, "Heidbüchel", [heid]), true)
    assert.equal(bakeryKeysTaken(keys, "Kockartz", [heid]), false)
    assert.equal(
      activePickupBakery(["Heidbüchel", "Kockartz"], "Heidbüchel", []),
      "Heidbüchel",
    )
  })

  it("opens the Heidbüchel note after that bakery is packed, while Kockartz stays open", () => {
    const packed = { mixed: ["Heidbüchel"], marienborn: ["Heidbüchel"] }
    assert.equal(bakeryPickupReady(["mixed", "marienborn"], packed, "Heidbüchel"), true)
    assert.equal(bakeryPickupReady(["mixed"], packed, "Kockartz"), false)
    assert.equal(stopFullyCollected(["Heidbüchel", "Kockartz"], packed.mixed, [heid, kock], [heid, kock]), false)
  })

  it("closes the mixed stop only after Kockartz is packed too", () => {
    assert.equal(
      stopFullyCollected(["Heidbüchel", "Kockartz"], ["Heidbüchel", "Kockartz"], [heid, kock], [heid, kock]),
      true,
    )
    assert.equal(
      activePickupBakery(["Heidbüchel", "Kockartz"], "Heidbüchel", ["Heidbüchel"]),
      "Kockartz",
    )
  })

  it("lets Marienborn confirm after the Heidbüchel note, without waiting for Kockartz", () => {
    const collected = stopFullyCollected(["Heidbüchel"], ["Heidbüchel"], [marien], [marien])
    assert.equal(collected, true)
    assert.equal(
      stopButton({ driving: true, collected, photographed: true, meters: 10 }),
      "confirm",
    )
    assert.equal(
      stopButton({ driving: true, collected, photographed: false, meters: 10 }),
      "collect",
    )
  })

  it("closes only the bakery being packed and opens that bakery note", () => {
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
    assert.match(goods, /collected\.toggle\(stopId, \[bakery\]\)/)
    assert.match(goods, /bakeryKeysTaken\(itemKeys, bakery, takenHere\)/)
    assert.match(goods, /bakeryPickupReady\(pending\[bakery\], packed, bakery\)/)
    assert.match(camera, /pickupReady\.ready && pickupReady\.left === 0/)
  })
})
