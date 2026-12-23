import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { ARRIVED_METERS, confirmAllowed } from "./arrived.ts"
import { customerStopButton } from "./driver-action.ts"
import { confirmFillPercent, confirmFillStart, confirmOdometerText } from "./confirm-odometer.ts"

describe("Bestätigen odometer", () => {
  it("shows the meters to the client on the confirm button", () => {
    assert.equal(confirmOdometerText(240.4), "240 m")
    assert.equal(confirmOdometerText(30), "30 m")
    assert.equal(confirmOdometerText(0), "0 m")
  })

  it("keeps the unknown reading when the phone has no position", () => {
    assert.equal(confirmOdometerText(null), "")
    assert.equal(confirmFillPercent(null, 400), 0)
    assert.equal(confirmFillStart(null, null), null)
  })

  it("starts the fill at zero on the first reading and grows as the remaining distance shrinks", () => {
    assert.equal(confirmFillStart(null, 430), 430)
    assert.equal(confirmFillPercent(430, 430), 0)
    assert.equal(confirmFillPercent(240, 440), 50)
    assert.equal(confirmFillPercent(140, 440), 75)
    assert.equal(confirmFillPercent(430, 430) < confirmFillPercent(230, 430), true)
  })

  it("fills Bestätigen completely inside 40 meters", () => {
    assert.equal(ARRIVED_METERS, 40)
    assert.equal(confirmFillPercent(40, 430), 100)
    assert.equal(confirmFillPercent(12, 430), 100)
    assert.equal(confirmFillPercent(0, 80), 100)
    assert.equal(confirmAllowed({ meters: 40, radius: 40, located: true }), true)
    assert.equal(confirmAllowed({ meters: 41, radius: 40, located: true }), false)
  })

  it("widens the scale if the driver gets farther, and drops the fill with the remaining distance", () => {
    assert.equal(confirmFillStart(430, 500), 500)
    assert.equal(confirmFillPercent(500, 500), 0)
    assert.equal(confirmFillPercent(280, 500) < confirmFillPercent(180, 500), true)
  })

  it("puts the odometer and the green fill on Bestätigen, and leaves the line under Trinkgeld only while collecting", () => {
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const driving = goods.slice(goods.indexOf("const arrived = confirmAllowed"))
    assert.match(button, /data-stop-distance/)
    assert.match(button, /confirmOdometerText/)
    assert.match(button, /confirmFillPercent/)
    assert.match(button, /data-confirm-fill/)
    assert.match(button, /bg-neutral-400/)
    assert.match(button, /bg-green-600/)
    assert.doesNotMatch(button, /confirmButtonGreen/)
    assert.match(goods, /meters=\{meters\}/)
    assert.doesNotMatch(driving, /data-stop-distance/)
    assert.match(goods, /CollectGoodsButton[\s\S]*data-stop-distance|data-stop-distance[\s\S]*CollectGoodsButton/)
    assert.match(list, /CustomerStopActions/)
    assert.match(list, /shopify=\{stop.canComplete\}/)
  })

  it("keeps Go, collect, bakery photo and a reopened delivered stop on the old buttons", () => {
    assert.equal(
      customerStopButton({ driving: true, collected: true, photographed: true, meters: 80 }),
      "go",
    )
    assert.equal(
      customerStopButton({ driving: false, collected: false, photographed: true, meters: 80 }),
      "collect",
    )
    assert.equal(
      customerStopButton({ driving: true, collected: true, photographed: false, meters: 12 }),
      "confirm",
    )
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    assert.match(list, /delivered \|\| own \|\| \(isPickup\(stop\) && stop\.bakery\) \? null/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(button, /confirmPressAction/)
    assert.match(button, /data-confirm-too-far/)
    assert.match(button, /readDeliveries\(day\)/)
  })

  it("does not confirm from a partial fill while the driver is still far away", () => {
    assert.equal(confirmFillPercent(120, 400) > 0, true)
    assert.equal(confirmFillPercent(120, 400) < 100, true)
    assert.equal(confirmAllowed({ meters: 120, radius: 40, located: true }), false)
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    assert.match(button, /confirmPressAction/)
    assert.match(button, /too-far/)
    assert.doesNotMatch(button, /disabled=\{!arrived\}/)
  })
})
